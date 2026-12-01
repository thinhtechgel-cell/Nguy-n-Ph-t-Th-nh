import {
  HydraulicNetwork,
  PsoConfig,
  PsoIterationPoint,
  PsoResult,
} from '../types/hydraulic';
import { runEpsSimulation } from './hydraulicSolver';

interface Particle {
  position: number[];
  velocity: number[];
  pBestPos: number[];
  pBestFit: number;
}

/**
 * Mở rộng vector biến quyết định theo khối thời gian (3h hoặc 1h) thành lịch trình 24 giờ cho Bơm và PRV.
 */
function decodeDecisionVector(
  vector: number[],
  config: PsoConfig
): {
  pumpOverrides: Record<string, number[]>;
  prvOverrides: Record<string, number[]>;
} {
  const numBlocks = 24 / config.controlBlockHours;
  const pumpOverrides: Record<string, number[]> = {};
  const prvOverrides: Record<string, number[]> = {};
  let offset = 0;

  for (const pumpId of config.optimizePumpIds) {
    const sched = new Array(24).fill(1.0);
    for (let b = 0; b < numBlocks; b++) {
      const val = vector[offset + b];
      for (let h = b * config.controlBlockHours; h < (b + 1) * config.controlBlockHours; h++) {
        sched[h] = Number(val.toFixed(3));
      }
    }
    pumpOverrides[pumpId] = sched;
    offset += numBlocks;
  }

  for (const prvId of config.optimizePrvIds) {
    const sched = new Array(24).fill(22.0);
    for (let b = 0; b < numBlocks; b++) {
      const val = vector[offset + b];
      for (let h = b * config.controlBlockHours; h < (b + 1) * config.controlBlockHours; h++) {
        sched[h] = Number(val.toFixed(2));
      }
    }
    prvOverrides[prvId] = sched;
    offset += numBlocks;
  }

  return { pumpOverrides, prvOverrides };
}

function evaluateParticleFitness(
  network: HydraulicNetwork,
  vector: number[],
  config: PsoConfig
): {
  fitness: number;
  costVnd: number;
  avgPressure: number;
  violations: number;
} {
  const { pumpOverrides, prvOverrides } = decodeDecisionVector(vector, config);
  const sim = runEpsSimulation(network, {
    pumpOverrides,
    prvOverrides,
    tariff: config.tariff,
    skipAlerts: true,
  });

  // 1. Electricity cost (normalized in thousands of VNĐ for balanced scale)
  const costTerm = (sim.kpis.dailyElectricityCostVnd / 1000) * config.electricityWeight;

  // 2. Excess pressure / leakage index (m^3/day leakage + excess head above required)
  let excessPressureSum = 0;
  let violations = 0;
  let penaltySum = 0;

  for (const step of sim.hourly) {
    for (const node of network.nodes) {
      if (node.type !== 'junction') continue;
      const nr = step.nodes[node.id];
      if (!nr) continue;
      const reqP = node.requiredPressure > 0 ? node.requiredPressure : network.tcvn.minPressure;
      const maxP = network.tcvn.maxPressure;

      if (nr.pressure < reqP) {
        const deficit = reqP - nr.pressure;
        violations++;
        penaltySum += (deficit * deficit + deficit * 5) * (config.penaltyWeight / 100);
      } else if (nr.pressure > maxP) {
        const excess = nr.pressure - maxP;
        violations++;
        penaltySum += (excess * excess + excess * 3) * (config.penaltyWeight / 120);
      }

      if (nr.pressure > reqP) {
        excessPressureSum += nr.pressure - reqP;
      }
    }
  }

  // PDA demand shortfall penalty
  if (sim.kpis.pdaSatisfactionPct < 99.5) {
    const shortfall = 100 - sim.kpis.pdaSatisfactionPct;
    penaltySum += shortfall * shortfall * (config.penaltyWeight / 20);
  }

  // Smoothness penalty on rapid pump speed swings
  let smoothPenalty = 0;
  for (const pumpId of config.optimizePumpIds) {
    const sched = pumpOverrides[pumpId];
    for (let h = 1; h < 24; h++) {
      const diff = Math.abs(sched[h] - sched[h - 1]);
      smoothPenalty += diff * 8;
    }
  }

  const leakageTerm =
    (sim.kpis.totalLeakageM3 * 12 + excessPressureSum * 0.45) * config.leakageWeight;

  const fitness = costTerm + leakageTerm + penaltySum + smoothPenalty;

  return {
    fitness,
    costVnd: sim.kpis.dailyElectricityCostVnd,
    avgPressure: sim.kpis.avgPressureAll24h,
    violations,
  };
}

/**
 * Chạy thuật toán Tối ưu Bầy đàn (PSO) bất đồng bộ để tối ưu lịch tốc độ bơm & áp lực đặt PRV 24h.
 */
export async function runPsoOptimization(
  network: HydraulicNetwork,
  config: PsoConfig,
  callbacks: {
    onIteration: (point: PsoIterationPoint, partialBestVector: number[]) => void;
    shouldStop: () => boolean;
  }
): Promise<PsoResult> {
  const t0 = performance.now();
  const baselineSim = runEpsSimulation(network, {
    tariff: config.tariff,
    skipAlerts: true,
  });

  const numBlocks = 24 / config.controlBlockHours;
  const nPumps = config.optimizePumpIds.length;
  const nPrvs = config.optimizePrvIds.length;
  const dim = (nPumps + nPrvs) * numBlocks;

  if (dim === 0) {
    return {
      completed: true,
      stoppedEarly: false,
      elapsedMs: 0,
      history: [],
      baselineKpis: baselineSim.kpis,
      optimizedKpis: baselineSim.kpis,
      optimizedPumpSchedules: {},
      optimizedPrvSchedules: {},
      optimizedSimulation: baselineSim,
    };
  }

  // Variable bounds
  const lowerBounds: number[] = [];
  const upperBounds: number[] = [];
  for (let p = 0; p < nPumps; p++) {
    for (let b = 0; b < numBlocks; b++) {
      lowerBounds.push(config.pumpSpeedMin);
      upperBounds.push(config.pumpSpeedMax);
    }
  }
  for (let v = 0; v < nPrvs; v++) {
    for (let b = 0; b < numBlocks; b++) {
      lowerBounds.push(config.prvSettingMin);
      upperBounds.push(config.prvSettingMax);
    }
  }

  // Initialize swarm (seed particle 0 with current baseline schedule so PSO never degrades baseline!)
  const particles: Particle[] = [];
  let gBestPos = new Array(dim).fill(0);
  let gBestFit = Infinity;
  let gBestCost = baselineSim.kpis.dailyElectricityCostVnd;
  let gBestAvgP = baselineSim.kpis.avgPressureAll24h;
  let gBestViol = 0;

  for (let i = 0; i < config.swarmSize; i++) {
    const pos = new Array(dim).fill(0);
    const vel = new Array(dim).fill(0);

    if (i === 0) {
      // Seed current network parameters
      let offset = 0;
      for (const pumpId of config.optimizePumpIds) {
        const link = network.links.find((l) => l.id === pumpId);
        for (let b = 0; b < numBlocks; b++) {
          const h = b * config.controlBlockHours;
          const v = link?.pumpSchedule24h?.[h] ?? link?.pumpSpeed ?? 1.0;
          pos[offset + b] = Math.min(upperBounds[offset + b], Math.max(lowerBounds[offset + b], v));
        }
        offset += numBlocks;
      }
      for (const prvId of config.optimizePrvIds) {
        const link = network.links.find((l) => l.id === prvId);
        for (let b = 0; b < numBlocks; b++) {
          const h = b * config.controlBlockHours;
          const v = link?.prvSchedule24h?.[h] ?? link?.prvSetting ?? 22;
          pos[offset + b] = Math.min(upperBounds[offset + b], Math.max(lowerBounds[offset + b], v));
        }
        offset += numBlocks;
      }
    } else {
      for (let d = 0; d < dim; d++) {
        const range = upperBounds[d] - lowerBounds[d];
        pos[d] = lowerBounds[d] + Math.random() * range;
        vel[d] = (Math.random() - 0.5) * range * 0.2;
      }
    }

    const evalRes = evaluateParticleFitness(network, pos, config);
    particles.push({
      position: pos,
      velocity: vel,
      pBestPos: [...pos],
      pBestFit: evalRes.fitness,
    });

    if (evalRes.fitness < gBestFit) {
      gBestFit = evalRes.fitness;
      gBestPos = [...pos];
      gBestCost = evalRes.costVnd;
      gBestAvgP = evalRes.avgPressure;
      gBestViol = evalRes.violations;
    }
  }

  const history: PsoIterationPoint[] = [];
  let stoppedEarly = false;

  for (let iter = 1; iter <= config.maxIterations; iter++) {
    if (callbacks.shouldStop()) {
      stoppedEarly = true;
      break;
    }

    // Linearly decaying inertia weight for stronger exploration -> exploitation
    const w =
      config.inertiaWeight * (1 - 0.45 * (iter / Math.max(config.maxIterations, 1)));
    let sumFit = 0;

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      for (let d = 0; d < dim; d++) {
        const r1 = Math.random();
        const r2 = Math.random();
        const range = upperBounds[d] - lowerBounds[d];
        const vMax = range * 0.35;

        let newVel =
          w * p.velocity[d] +
          config.cognitiveCoeff * r1 * (p.pBestPos[d] - p.position[d]) +
          config.socialCoeff * r2 * (gBestPos[d] - p.position[d]);

        newVel = Math.max(-vMax, Math.min(vMax, newVel));
        let newPos = p.position[d] + newVel;

        // Reflecting boundary clamping
        if (newPos < lowerBounds[d]) {
          newPos = lowerBounds[d];
          newVel *= -0.3;
        } else if (newPos > upperBounds[d]) {
          newPos = upperBounds[d];
          newVel *= -0.3;
        }

        p.velocity[d] = newVel;
        p.position[d] = newPos;
      }

      const evalRes = evaluateParticleFitness(network, p.position, config);
      sumFit += evalRes.fitness;

      if (evalRes.fitness < p.pBestFit) {
        p.pBestFit = evalRes.fitness;
        p.pBestPos = [...p.position];
      }
      if (evalRes.fitness < gBestFit) {
        gBestFit = evalRes.fitness;
        gBestPos = [...p.position];
        gBestCost = evalRes.costVnd;
        gBestAvgP = evalRes.avgPressure;
        gBestViol = evalRes.violations;
      }
    }

    const point: PsoIterationPoint = {
      iteration: iter,
      bestFitness: gBestFit,
      avgFitness: sumFit / particles.length,
      bestCostVnd: gBestCost,
      bestAvgPressure: gBestAvgP,
      violations: gBestViol,
    };
    history.push(point);
    callbacks.onIteration(point, gBestPos);

    // Yield to browser event loop so UI updates smoothly
    await new Promise((resolve) => setTimeout(resolve, 10));
  }

  const { pumpOverrides, prvOverrides } = decodeDecisionVector(gBestPos, config);
  const optimizedSimulation = runEpsSimulation(network, {
    pumpOverrides,
    prvOverrides,
    tariff: config.tariff,
    skipAlerts: false,
  });

  return {
    completed: !stoppedEarly,
    stoppedEarly,
    elapsedMs: Math.round(performance.now() - t0),
    history,
    baselineKpis: baselineSim.kpis,
    optimizedKpis: optimizedSimulation.kpis,
    optimizedPumpSchedules: pumpOverrides,
    optimizedPrvSchedules: prvOverrides,
    optimizedSimulation,
  };
}
