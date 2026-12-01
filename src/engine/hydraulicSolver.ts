import {
  ElectricityTariff,
  HourlyLinkResult,
  HourlyNodeResult,
  HourlyStepResult,
  HydraulicAlert,
  HydraulicLink,
  HydraulicNetwork,
  HydraulicNode,
  LinkOperationalState,
  PumpCurve,
  SimulationResult,
  SolverMode,
} from '../types/hydraulic';

export const DEFAULT_TARIFF: ElectricityTariff = {
  offPeakPrice: 1100, // 22h - 04h
  normalPrice: 1750, // 05h - 08h, 12h - 16h, 21h
  peakPrice: 3150, // 09h - 11h, 17h - 20h
};

export function getTariffForHour(hour: number, tariff: ElectricityTariff): number {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 22 || h <= 4) return tariff.offPeakPrice;
  if ((h >= 9 && h <= 11) || (h >= 17 && h <= 20)) return tariff.peakPrice;
  return tariff.normalPrice;
}

/**
 * Giải hệ phương trình tuyến tính A * x = b bằng khử Gauss có chọn phần tử trụ từng phần.
 */
function solveLinearSystem(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  if (n === 0) return [];
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let maxRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let row = col + 1; row < n; row++) {
      const val = Math.abs(M[row][col]);
      if (val > maxVal) {
        maxVal = val;
        maxRow = row;
      }
    }
    if (maxVal < 1e-14) {
      // Regularize tiny pivot to avoid NaN on disconnected subgraphs
      M[col][col] = 1e-9;
    } else if (maxRow !== col) {
      const tmp = M[col];
      M[col] = M[maxRow];
      M[maxRow] = tmp;
    }

    const pivot = M[col][col];
    for (let row = col + 1; row < n; row++) {
      const factor = M[row][col] / pivot;
      if (factor === 0) continue;
      for (let j = col; j <= n; j++) {
        M[row][j] -= factor * M[col][j];
      }
    }
  }

  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = M[i][n];
    for (let j = i + 1; j < n; j++) {
      sum -= M[i][j] * x[j];
    }
    x[i] = sum / M[i][i];
  }
  return x;
}

/**
 * Đánh giá lưu lượng và đạo hàm dQ/d(dH) cho một phần tử ống theo Hazen-Williams.
 * dH = H_from - H_to (m). Trả về Q (m3/s) và dQ_dH (m2/s).
 */
function evaluatePipeFlow(
  dH: number,
  length: number,
  diameterMm: number,
  roughnessC: number
): { q: number; g: number; r: number } {
  const L = Math.max(length, 0.5);
  const D = Math.max(diameterMm / 1000, 0.015);
  const C = Math.max(roughnessC, 20);
  const r = 10.67 * L * Math.pow(C, -1.852) * Math.pow(D, -4.87);

  const qLin = 1e-5; // 0.01 L/s linearization threshold
  const hLin = r * Math.pow(qLin, 1.852);
  const absH = Math.abs(dH);

  if (absH <= hLin) {
    const gLin = qLin / Math.max(hLin, 1e-12);
    return { q: dH * gLin, g: gLin, r };
  }

  const sign = dH >= 0 ? 1 : -1;
  const qMag = Math.pow(absH / r, 1 / 1.852);
  const g = qMag / (1.852 * absH);
  return { q: sign * qMag, g, r };
}

/**
 * Đánh giá lưu lượng bơm Q (m3/s) từ chênh lệch cột áp dH_gain = H_to - H_from (m)
 * Đường đặc tính bơm: H_p(Q) = w^2 * H0 - a * w^(2-n) * Q^n, với n = 2.
 */
function evaluatePumpFlow(
  hFrom: number,
  hTo: number,
  speed: number,
  curve: PumpCurve | undefined
): { q: number; g: number; headGain: number; efficiency: number; powerKw: number; state: LinkOperationalState } {
  if (!curve || speed <= 0.05) {
    return { q: 0, g: 1e-10, headGain: 0, efficiency: 0, powerKw: 0, state: 'pump_off_check' };
  }

  const H0 = curve.shutoffHead;
  const Qd = Math.max(curve.designFlow / 1000, 0.005); // m3/s
  const Hd = Math.min(curve.designHead, H0 * 0.95);
  const a = Math.max(H0 - Hd, 0.5) / (Qd * Qd);

  const hShutoffScaled = speed * speed * H0;
  const requiredGain = hTo - hFrom;

  if (requiredGain >= hShutoffScaled) {
    // Pump cannot overcome downstream head -> check valve closed
    return {
      q: 0,
      g: 1e-10,
      headGain: Math.max(0, hShutoffScaled),
      efficiency: 0,
      powerKw: 0,
      state: 'pump_off_check',
    };
  }

  // Solve: hShutoffScaled - a * Q^2 = requiredGain (since n = 2, w^(2-2) = 1)
  const headDropAvailable = Math.max(hShutoffScaled - requiredGain, 1e-6);
  const qMaxPhys = (curve.maxFlow / 1000) * speed * 1.25;
  const q = Math.min(Math.sqrt(headDropAvailable / a), qMaxPhys);
  const g = 1 / Math.max(2 * a * q, 1e-3);

  const actualGain = hShutoffScaled - a * q * q;
  const qRatio = q / (Qd * speed);
  const eff = Math.max(
    0.25,
    curve.peakEfficiency * (1 - 0.65 * Math.pow(qRatio - 1, 2))
  );
  const motorEff = 0.92;
  const powerKw = Math.max(0, (9.81 * q * Math.max(actualGain, 0)) / (eff * motorEff));

  return {
    q,
    g,
    headGain: actualGain,
    efficiency: eff,
    powerKw,
    state: 'pump_on',
  };
}

function getPatternMultiplier(
  network: HydraulicNetwork,
  patternId: string,
  hour: number
): number {
  const pat = network.patterns.find((p) => p.id === patternId);
  if (!pat || pat.multipliers.length === 0) return 1.0;
  return pat.multipliers[hour % pat.multipliers.length] ?? 1.0;
}

export function validateNetworkTopology(network: HydraulicNetwork): string[] {
  const errors: string[] = [];
  if (network.nodes.length === 0) {
    errors.push('Mạng lưới chưa có nút nào.');
    return errors;
  }
  const hasSource = network.nodes.some((n) => n.type === 'reservoir' || n.type === 'tank');
  if (!hasSource) {
    errors.push('Mạng lưới cần ít nhất một Bể chứa (Reservoir) hoặc Đài nước (Tank) làm nguồn cấp.');
  }
  const nodeIds = new Set(network.nodes.map((n) => n.id));
  for (const link of network.links) {
    if (!nodeIds.has(link.fromId) || !nodeIds.has(link.toId)) {
      errors.push(`Đoạn ${link.name} tham chiếu tới nút không tồn tại.`);
    }
    if (link.fromId === link.toId) {
      errors.push(`Đoạn ${link.name} có nút đầu và nút cuối trùng nhau.`);
    }
    if (link.type === 'pipe' && (link.length <= 0 || link.diameter <= 0)) {
      errors.push(`Ống ${link.name} phải có chiều dài > 0 m và đường kính > 0 mm.`);
    }
    if (link.type === 'pump' && !network.curves.some((c) => c.id === link.pumpCurveId)) {
      errors.push(`Bơm ${link.name} chưa gắn đường đặc tính bơm hợp lệ.`);
    }
  }
  return errors;
}

/**
 * Giải một bước thủy lực tại giờ t (Newton-Raphson theo cân bằng nút + máy trạng thái PRV + PDA Wagner)
 */
function solveSingleHour(
  network: HydraulicNetwork,
  hour: number,
  tankLevels: Record<string, number>,
  solverMode: SolverMode,
  pumpOverrides?: Record<string, number[]>,
  prvOverrides?: Record<string, number[]>
): {
  step: HourlyStepResult;
  tankNetInflowsM3s: Record<string, number>;
} {
  const nodes = network.nodes;
  const links = network.links;
  const nNodes = nodes.length;
  const nodeIdx = new Map<string, number>();
  nodes.forEach((n, idx) => nodeIdx.set(n.id, idx));

  // Initial head estimates
  const fixedHead = new Map<number, number>();
  let avgSourceHead = 30;
  let sourceCount = 0;

  nodes.forEach((node, idx) => {
    if (node.type === 'reservoir') {
      const h = node.reservoirHead ?? node.elevation + 2;
      fixedHead.set(idx, h);
      avgSourceHead += h;
      sourceCount++;
    } else if (node.type === 'tank') {
      const lvl = tankLevels[node.id] ?? node.tankInitLevel ?? 5;
      const h = node.elevation + lvl;
      fixedHead.set(idx, h);
      avgSourceHead += h;
      sourceCount++;
    }
  });
  if (sourceCount > 0) avgSourceHead = (avgSourceHead - 30) / sourceCount;

  const H = nodes.map((node, idx) => {
    if (fixedHead.has(idx)) return fixedHead.get(idx)!;
    return node.elevation + Math.max(node.requiredPressure || 15, 18) + 10;
  });

  // PRV discrete states tracked across outer iterations
  const prvStates: Record<string, 'open' | 'active_prv' | 'closed'> = {};
  links.forEach((l) => {
    if (l.type === 'prv') {
      prvStates[l.id] = l.status === 'closed' ? 'closed' : 'active_prv';
    }
  });

  let converged = false;
  let totalIterations = 0;
  let maxResidual = 0;

  const maxOuter = 6;
  const maxNewton = 30;

  for (let outer = 0; outer < maxOuter; outer++) {
    // Effective fixed heads including active PRV downstream nodes
    const effectiveFixed = new Map<number, number>(fixedHead);
    const activePrvDownstreamIdxToLink = new Map<number, HydraulicLink>();

    for (const link of links) {
      if (link.type === 'prv' && link.status !== 'closed' && prvStates[link.id] === 'active_prv') {
        const toIdx = nodeIdx.get(link.toId);
        if (toIdx !== undefined && !fixedHead.has(toIdx)) {
          const prvSet =
            prvOverrides?.[link.id]?.[hour] ??
            link.prvSchedule24h?.[hour] ??
            link.prvSetting ??
            22;
          const targetHead = nodes[toIdx].elevation + prvSet;
          effectiveFixed.set(toIdx, targetHead);
          H[toIdx] = targetHead;
          activePrvDownstreamIdxToLink.set(toIdx, link);
        }
      }
    }

    const unknownIndices: number[] = [];
    const globalToUnknown = new Map<number, number>();
    for (let i = 0; i < nNodes; i++) {
      if (!effectiveFixed.has(i)) {
        globalToUnknown.set(i, unknownIndices.length);
        unknownIndices.push(i);
      }
    }

    const nUnk = unknownIndices.length;

    for (let iter = 0; iter < maxNewton; iter++) {
      totalIterations++;
      const J: number[][] = Array.from({ length: nUnk }, () => new Array(nUnk).fill(0));
      const F: number[] = new Array(nUnk).fill(0);

      // 1. Nodal demands + PDA + Emitters
      for (let u = 0; u < nUnk; u++) {
        const i = unknownIndices[u];
        const node = nodes[i];
        const mult = getPatternMultiplier(network, node.patternId, hour);
        const qReq = (node.baseDemand * mult) / 1000; // m3/s
        const P = H[i] - node.elevation;

        let qOut = qReq;
        let dQ_dH = 0;

        if (solverMode === 'PDA' && qReq > 0) {
          const pMin = network.tcvn.pdaMinPressure ?? 0;
          const pReq = Math.max(node.requiredPressure || network.tcvn.minPressure, pMin + 1);
          if (P <= pMin) {
            qOut = 0;
            dQ_dH = 0;
          } else if (P < pReq) {
            const ratio = (P - pMin) / (pReq - pMin);
            const sqrtRatio = Math.sqrt(ratio);
            qOut = qReq * sqrtRatio;
            dQ_dH += (qReq * 0.5) / ((pReq - pMin) * Math.max(sqrtRatio, 0.05));
          }
        }

        // Emitter leakage: Q_leak = C_e * P^0.5 (L/s -> m3/s)
        if (node.emitterCoeff > 0 && P > 0) {
          const cM3s = node.emitterCoeff / 1000;
          const sqrtP = Math.sqrt(Math.max(P, 0.01));
          qOut += cM3s * sqrtP;
          dQ_dH += (0.5 * cM3s) / sqrtP;
        }

        // Residual convention: F_i = sum(Q_out_pipes) + Q_demand - sum(Q_in_pipes) = 0
        F[u] += qOut;
        J[u][u] += dQ_dH;
      }

      // 2. Link contributions
      for (const link of links) {
        if (link.status === 'closed') continue;
        const i = nodeIdx.get(link.fromId);
        const j = nodeIdx.get(link.toId);
        if (i === undefined || j === undefined) continue;

        let q = 0;
        let g = 0;

        if (link.type === 'pipe') {
          const res = evaluatePipeFlow(H[i] - H[j], link.length, link.diameter, link.roughness);
          q = res.q;
          g = res.g;
        } else if (link.type === 'pump') {
          const curve = network.curves.find((c) => c.id === link.pumpCurveId);
          const speed =
            pumpOverrides?.[link.id]?.[hour] ??
            link.pumpSchedule24h?.[hour] ??
            link.pumpSpeed ??
            1.0;
          const res = evaluatePumpFlow(H[i], H[j], speed, curve);
          q = res.q;
          g = res.g;
        } else if (link.type === 'prv') {
          const pState = prvStates[link.id];
          if (pState === 'closed') {
            q = 0;
            g = 1e-10;
          } else if (pState === 'open') {
            const res = evaluatePipeFlow(H[i] - H[j], 5, link.diameter, 130);
            q = res.q;
            g = res.g;
          } else {
            // Active PRV: node j is clamped to targetHead!
            // What is flow leaving node j into downstream network + demand at j?
            //Wait: if active_prv fixes H[j], we should compute flow Q_prv AFTER computing node j's outgoing pipes,
            //OR represent active PRV as a high-conductance diode only when j isn't clamped, OR compute Q_prv directly!
            // Actually, look how clean it is: we skip PRV in the pipe loop here and handle node i's outflow from PRV right below?
            // Wait: if node j is clamped to H_set, any pipe j -> k already uses H[j] = H_set in the pipe loop!
            // Only node i needs to know how much Q_prv flows from i -> j!
            // And Q_prv depends on H_other -> H_j, NOT on H_i (unless i feeds j). Wait: if j only connects to downstream pipes, Q_prv = sum(Q_out_from_j) + Q_dem_j, which is independent of H_i!
            // Wait: what if we instead model active PRV with a smooth penalty conductance on H[j] toward H_set when H[i] > H_set, OR compute Q_prv = sum(out_from_j) + Q_dem_j and add to F[u_i]?
            // Let's check: if node j is connected to pipes j->k, those pipes depend on H[k], so dQ_prv / dH[k] = -g_{jk}!
            // That couples row i to column k! Including that exact coupling is super easy:
            continue;
          }
        }

        // Flow q goes from i -> j
        const ui = globalToUnknown.get(i);
        const uj = globalToUnknown.get(j);

        if (ui !== undefined) {
          F[ui] += q;
          J[ui][ui] += g;
          if (uj !== undefined) {
            J[ui][uj] -= g;
          }
        }
        if (uj !== undefined) {
          F[uj] -= q;
          J[uj][uj] += g;
          if (ui !== undefined) {
            J[uj][ui] -= g;
          }
        }
      }

      // 3. Handle Active PRV flow balance conservation at upstream node i (since downstream node j has H[j] = H_set)
      for (const [jIdx, prvLink] of activePrvDownstreamIdxToLink.entries()) {
        const iIdx = nodeIdx.get(prvLink.fromId);
        if (iIdx === undefined) continue;
        const ui = globalToUnknown.get(iIdx);

        // Compute total flow required at node j (demand + emitter + net outflow through non-PRV links)
        const jNode = nodes[jIdx];
        const jMult = getPatternMultiplier(network, jNode.patternId, hour);
        let qReqJ = (jNode.baseDemand * jMult) / 1000;
        const pJ = H[jIdx] - jNode.elevation;
        if (solverMode === 'PDA' && qReqJ > 0) {
          const pMin = network.tcvn.pdaMinPressure ?? 0;
          const pReq = Math.max(jNode.requiredPressure || network.tcvn.minPressure, pMin + 1);
          if (pJ <= pMin) qReqJ = 0;
          else if (pJ < pReq) qReqJ *= Math.sqrt((pJ - pMin) / (pReq - pMin));
        }
        if (jNode.emitterCoeff > 0 && pJ > 0) {
          qReqJ += (jNode.emitterCoeff / 1000) * Math.sqrt(pJ);
        }

        if (ui !== undefined) {
          F[ui] += qReqJ;
        }

        // Add flows from all other open links connected to jIdx
        for (const other of links) {
          if (other.id === prvLink.id || other.status === 'closed') continue;
          const oi = nodeIdx.get(other.fromId);
          const oj = nodeIdx.get(other.toId);
          if (oi !== jIdx && oj !== jIdx) continue;

          const otherNodeIdx = oi === jIdx ? oj! : oi!;
          let qOutFromJ = 0;
          let gOther = 0;

          if (other.type === 'pipe') {
            const res = evaluatePipeFlow(
              H[jIdx] - H[otherNodeIdx],
              other.length,
              other.diameter,
              other.roughness
            );
            qOutFromJ = res.q;
            gOther = res.g;
          } else if (other.type === 'prv' && prvStates[other.id] === 'open') {
            const res = evaluatePipeFlow(H[jIdx] - H[otherNodeIdx], 5, other.diameter, 130);
            qOutFromJ = res.q;
            gOther = res.g;
          }

          if (ui !== undefined) {
            F[ui] += qOutFromJ;
            const uOther = globalToUnknown.get(otherNodeIdx);
            if (uOther !== undefined) {
              // d(qOutFromJ)/d(H_other) = -gOther
              J[ui][uOther] -= gOther;
            }
          }
        }
      }

      // Check convergence
      maxResidual = 0;
      for (let u = 0; u < nUnk; u++) {
        maxResidual = Math.max(maxResidual, Math.abs(F[u]));
      }
      if (maxResidual < 1e-6) {
        converged = true;
        break;
      }

      if (nUnk === 0) {
        converged = true;
        break;
      }

      const dH = solveLinearSystem(J, F.map((v) => -v));
      if (!dH) break;

      // Damped step to prevent overshoot
      let maxStep = 0;
      for (let u = 0; u < nUnk; u++) {
        maxStep = Math.max(maxStep, Math.abs(dH[u]));
      }
      const alpha = maxStep > 25 ? 25 / maxStep : 1.0;
      for (let u = 0; u < nUnk; u++) {
        const i = unknownIndices[u];
        H[i] += alpha * dH[u];
      }
    }

    // Verify PRV states & transition if needed
    let prvStateChanged = false;
    for (const link of links) {
      if (link.type !== 'prv' || link.status === 'closed') continue;
      const i = nodeIdx.get(link.fromId)!;
      const j = nodeIdx.get(link.toId)!;
      const prvSet =
        prvOverrides?.[link.id]?.[hour] ??
        link.prvSchedule24h?.[hour] ??
        link.prvSetting ??
        22;
      const hSet = nodes[j].elevation + prvSet;
      const curState = prvStates[link.id];

      if (curState === 'active_prv') {
        // Compute actual PRV flow
        const qPrv = computePrvActiveFlow(network, link, j, H, hour, solverMode);
        if (H[i] < hSet - 0.05) {
          prvStates[link.id] = 'open';
          prvStateChanged = true;
        } else if (qPrv < -1e-6) {
          prvStates[link.id] = 'closed';
          prvStateChanged = true;
        }
      } else if (curState === 'open') {
        if (H[j] > hSet + 0.05 && H[i] > hSet + 0.05) {
          prvStates[link.id] = 'active_prv';
          prvStateChanged = true;
        } else if (H[i] < H[j] - 0.02) {
          prvStates[link.id] = 'closed';
          prvStateChanged = true;
        }
      } else if (curState === 'closed') {
        if (H[i] > H[j] + 0.1) {
          prvStates[link.id] = H[i] > hSet ? 'active_prv' : 'open';
          prvStateChanged = true;
        }
      }
    }

    if (!prvStateChanged) break;
  }

  // Build final HourlyNodeResult & HourlyLinkResult
  const nodeResults: Record<string, HourlyNodeResult> = {};
  const linkResults: Record<string, HourlyLinkResult> = {};
  const tankNetInflowsM3s: Record<string, number> = {};

  nodes.forEach((n) => {
    if (n.type === 'tank') tankNetInflowsM3s[n.id] = 0;
  });

  let minP = Infinity;
  let maxP = -Infinity;
  let sumP = 0;
  let junctionCount = 0;
  let totalDemReq = 0;
  let totalDemAct = 0;
  let totalLeak = 0;
  let totalPumpKw = 0;

  let totalPatternMult = 0;
  let patternCount = 0;

  nodes.forEach((node, idx) => {
    const h = H[idx];
    const p = h - node.elevation;
    const mult = getPatternMultiplier(network, node.patternId, hour);
    const qReqLs = node.type === 'junction' ? node.baseDemand * mult : 0;
    let qActLs = qReqLs;

    if (node.type === 'junction') {
      totalPatternMult += mult;
      patternCount++;
      if (solverMode === 'PDA' && qReqLs > 0) {
        const pMin = network.tcvn.pdaMinPressure ?? 0;
        const pReq = Math.max(node.requiredPressure || network.tcvn.minPressure, pMin + 1);
        if (p <= pMin) qActLs = 0;
        else if (p < pReq) qActLs = qReqLs * Math.sqrt((p - pMin) / (pReq - pMin));
      }
    }

    const qLeakLs =
      node.type === 'junction' && node.emitterCoeff > 0 && p > 0
        ? node.emitterCoeff * Math.sqrt(p)
        : 0;

    if (node.type === 'junction') {
      minP = Math.min(minP, p);
      maxP = Math.max(maxP, p);
      sumP += p;
      junctionCount++;
      totalDemReq += qReqLs;
      totalDemAct += qActLs;
      totalLeak += qLeakLs;
    }

    nodeResults[node.id] = {
      nodeId: node.id,
      head: h,
      pressure: p,
      demandRequested: qReqLs,
      demandActual: qActLs,
      leakageFlow: qLeakLs,
      tankLevel: node.type === 'tank' ? tankLevels[node.id] ?? node.tankInitLevel ?? 5 : undefined,
      satisfactionRatio: qReqLs > 0 ? Math.min(1, qActLs / qReqLs) : 1,
    };
  });

  for (const link of links) {
    const i = nodeIdx.get(link.fromId);
    const j = nodeIdx.get(link.toId);
    if (i === undefined || j === undefined) continue;

    let qM3s = 0;
    let headloss = 0;
    let pumpHeadGain: number | undefined;
    let pumpPowerKw: number | undefined;
    let pumpEfficiency: number | undefined;
    let state: LinkOperationalState = link.status === 'closed' ? 'closed' : 'open';

    if (link.status !== 'closed') {
      if (link.type === 'pipe') {
        const res = evaluatePipeFlow(H[i] - H[j], link.length, link.diameter, link.roughness);
        qM3s = res.q;
        headloss = Math.abs(H[i] - H[j]);
      } else if (link.type === 'pump') {
        const curve = network.curves.find((c) => c.id === link.pumpCurveId);
        const speed =
          pumpOverrides?.[link.id]?.[hour] ??
          link.pumpSchedule24h?.[hour] ??
          link.pumpSpeed ??
          1.0;
        const res = evaluatePumpFlow(H[i], H[j], speed, curve);
        qM3s = res.q;
        pumpHeadGain = res.headGain;
        pumpPowerKw = res.powerKw;
        pumpEfficiency = res.efficiency;
        state = res.state;
        totalPumpKw += res.powerKw;
      } else if (link.type === 'prv') {
        const pState = prvStates[link.id];
        state = pState;
        if (pState === 'open') {
          const res = evaluatePipeFlow(H[i] - H[j], 5, link.diameter, 130);
          qM3s = res.q;
          headloss = Math.abs(H[i] - H[j]);
        } else if (pState === 'active_prv') {
          qM3s = computePrvActiveFlow(network, link, j, H, hour, solverMode);
          headloss = Math.max(0, H[i] - H[j]);
        }
      }
    }

    // Track tank net inflows
    if (nodes[j].type === 'tank') tankNetInflowsM3s[nodes[j].id] += qM3s;
    if (nodes[i].type === 'tank') tankNetInflowsM3s[nodes[i].id] -= qM3s;

    const area = Math.PI * Math.pow(Math.max(link.diameter / 1000, 0.015) / 2, 2);
    const vel = Math.abs(qM3s) / area;
    const lenKm = Math.max(link.length / 1000, 0.005);

    linkResults[link.id] = {
      linkId: link.id,
      flow: qM3s * 1000, // L/s
      velocity: vel,
      headloss,
      unitHeadloss: link.type === 'pipe' ? headloss / lenKm : 0,
      pumpHeadGain,
      pumpPowerKw,
      pumpEfficiency,
      state,
    };
  }

  return {
    step: {
      hour,
      converged,
      iterations: totalIterations,
      maxResidual,
      nodes: nodeResults,
      links: linkResults,
      summary: {
        minPressure: junctionCount > 0 ? minP : 0,
        avgPressure: junctionCount > 0 ? sumP / junctionCount : 0,
        maxPressure: junctionCount > 0 ? maxP : 0,
        totalDemandRequested: totalDemReq,
        totalDemandActual: totalDemAct,
        totalLeakage: totalLeak,
        totalPumpPowerKw: totalPumpKw,
        demandMultiplier: patternCount > 0 ? totalPatternMult / patternCount : 1,
      },
    },
    tankNetInflowsM3s,
  };
}

function computePrvActiveFlow(
  network: HydraulicNetwork,
  prvLink: HydraulicLink,
  jIdx: number,
  H: number[],
  hour: number,
  solverMode: SolverMode
): number {
  const nodes = network.nodes;
  const nodeIdx = new Map<string, number>();
  nodes.forEach((n, idx) => nodeIdx.set(n.id, idx));

  const jNode = nodes[jIdx];
  const jMult = getPatternMultiplier(network, jNode.patternId, hour);
  let qOut = (jNode.baseDemand * jMult) / 1000;
  const pJ = H[jIdx] - jNode.elevation;

  if (solverMode === 'PDA' && qOut > 0) {
    const pMin = network.tcvn.pdaMinPressure ?? 0;
    const pReq = Math.max(jNode.requiredPressure || network.tcvn.minPressure, pMin + 1);
    if (pJ <= pMin) qOut = 0;
    else if (pJ < pReq) qOut *= Math.sqrt((pJ - pMin) / (pReq - pMin));
  }
  if (jNode.emitterCoeff > 0 && pJ > 0) {
    qOut += (jNode.emitterCoeff / 1000) * Math.sqrt(pJ);
  }

  for (const other of network.links) {
    if (other.id === prvLink.id || other.status === 'closed') continue;
    const oi = nodeIdx.get(other.fromId);
    const oj = nodeIdx.get(other.toId);
    if (oi !== jIdx && oj !== jIdx) continue;
    const otherIdx = oi === jIdx ? oj! : oi!;
    if (other.type === 'pipe') {
      qOut += evaluatePipeFlow(H[jIdx] - H[otherIdx], other.length, other.diameter, other.roughness).q;
    }
  }
  return qOut;
}

/**
 * Group consecutive hours into clean Vietnamese badge text like "Cực trị 3h" or "5 bước".
 */
function buildAlerts(network: HydraulicNetwork, hourly: HourlyStepResult[]): HydraulicAlert[] {
  const alerts: HydraulicAlert[] = [];
  const tcvn = network.tcvn;

  for (const node of network.nodes) {
    if (node.type === 'junction') {
      const highHours: number[] = [];
      let peakP = -Infinity;
      const lowHours: number[] = [];
      let minP = Infinity;
      const negHours: number[] = [];

      for (const step of hourly) {
        const res = step.nodes[node.id];
        if (!res) continue;
        if (res.pressure > tcvn.maxPressure) {
          highHours.push(step.hour);
          peakP = Math.max(peakP, res.pressure);
        }
        const reqP = node.requiredPressure > 0 ? node.requiredPressure : tcvn.minPressure;
        if (res.pressure < 0) {
          negHours.push(step.hour);
          minP = Math.min(minP, res.pressure);
        } else if (res.pressure < reqP) {
          lowHours.push(step.hour);
          minP = Math.min(minP, res.pressure);
        }
      }

      if (negHours.length > 0) {
        alerts.push({
          id: `neg-${node.id}`,
          severity: 'error',
          elementId: node.id,
          elementName: node.name,
          elementType: 'node',
          title: 'Áp lực âm (Thiếu nguồn cấp)',
          detail: `Giá trị ${minP.toFixed(2)} m tại các giờ: ${negHours.map((h) => `${h}h`).join(', ')}.`,
          hours: negHours,
          firstHour: negHours[0],
          badgeText: `Nghiêm trọng ${negHours.length}h`,
        });
      }

      if (highHours.length > 0) {
        alerts.push({
          id: `high-${node.id}`,
          severity: 'warning',
          elementId: node.id,
          elementName: node.name,
          elementType: 'node',
          title: 'Áp lực cao vượt ngưỡng TCVN',
          detail: `Giá trị ${peakP.toFixed(2)} m (ngưỡng ≤ ${tcvn.maxPressure} m) tại các giờ: ${highHours.map((h) => `${h}h`).join(', ')}.`,
          hours: highHours,
          firstHour: highHours[0],
          badgeText: `Cực trị ${highHours.length}h`,
        });
      }

      if (lowHours.length > 0) {
        const reqP = node.requiredPressure > 0 ? node.requiredPressure : tcvn.minPressure;
        alerts.push({
          id: `low-${node.id}`,
          severity: 'warning',
          elementId: node.id,
          elementName: node.name,
          elementType: 'node',
          title: 'Áp lực dưới yêu cầu TCVN',
          detail: `Giá trị ${minP.toFixed(2)} m (ngưỡng ≥ ${reqP} m) tại các giờ: ${lowHours.map((h) => `${h}h`).join(', ')}.`,
          hours: lowHours,
          firstHour: lowHours[0],
          badgeText: `Cực trị ${lowHours.length}h`,
        });
      }
    } else if (node.type === 'tank') {
      const emptyHours: number[] = [];
      const fullHours: number[] = [];
      const minLvl = node.tankMinLevel ?? 1.5;
      const maxLvl = node.tankMaxLevel ?? 10;
      for (const step of hourly) {
        const lvl = step.nodes[node.id]?.tankLevel;
        if (lvl === undefined) continue;
        if (lvl <= minLvl + 0.05) emptyHours.push(step.hour);
        if (lvl >= maxLvl - 0.05) fullHours.push(step.hour);
      }
      if (emptyHours.length > 0) {
        alerts.push({
          id: `tank-low-${node.id}`,
          severity: 'warning',
          elementId: node.id,
          elementName: node.name,
          elementType: 'node',
          title: 'Đài nước chạm mực tối thiểu',
          detail: `Mực nước xuống mức ${minLvl.toFixed(1)} m tại các giờ: ${emptyHours.map((h) => `${h}h`).join(', ')}.`,
          hours: emptyHours,
          firstHour: emptyHours[0],
          badgeText: `${emptyHours.length} bước`,
        });
      }
      if (fullHours.length > 0) {
        alerts.push({
          id: `tank-full-${node.id}`,
          severity: 'info',
          elementId: node.id,
          elementName: node.name,
          elementType: 'node',
          title: 'Đài nước đầy ngưỡng tràn',
          detail: `Mực nước đạt tối đa ${maxLvl.toFixed(1)} m tại các giờ: ${fullHours.map((h) => `${h}h`).join(', ')}.`,
          hours: fullHours,
          firstHour: fullHours[0],
          badgeText: `${fullHours.length} bước`,
        });
      }
    }
  }

  for (const link of network.links) {
    if (link.type === 'pipe') {
      const highVelHours: number[] = [];
      const lowVelHours: number[] = [];
      let peakV = 0;
      let minV = Infinity;

      for (const step of hourly) {
        const res = step.links[link.id];
        if (!res) continue;
        if (res.velocity > tcvn.maxVelocity) {
          highVelHours.push(step.hour);
          peakV = Math.max(peakV, res.velocity);
        }
        if (res.velocity < tcvn.minVelocity) {
          lowVelHours.push(step.hour);
          minV = Math.min(minV, res.velocity);
        }
      }

      if (highVelHours.length > 0) {
        alerts.push({
          id: `vel-high-${link.id}`,
          severity: 'warning',
          elementId: link.id,
          elementName: link.name,
          elementType: 'link',
          title: 'Vận tốc vượt giới hạn TCVN',
          detail: `Đạt ${peakV.toFixed(2)} m/s (ngưỡng ≤ ${tcvn.maxVelocity} m/s) tại các giờ: ${highVelHours.map((h) => `${h}h`).join(', ')}.`,
          hours: highVelHours,
          firstHour: highVelHours[0],
          badgeText: `Cực trị ${highVelHours.length}h`,
        });
      }
      if (lowVelHours.length > 0) {
        alerts.push({
          id: `vel-low-${link.id}`,
          severity: 'info',
          elementId: link.id,
          elementName: link.name,
          elementType: 'link',
          title: 'Vận tốc thấp dễ lắng cặn',
          detail: `Tối thiểu ${minV.toFixed(2)} m/s (ngưỡng tự làm sạch ≥ ${tcvn.minVelocity} m/s) trong ${lowVelHours.length} giờ.`,
          hours: lowVelHours,
          firstHour: lowVelHours[0],
          badgeText: `${lowVelHours.length} bước`,
        });
      }
    } else if (link.type === 'pump') {
      const offHours: number[] = [];
      for (const step of hourly) {
        const res = step.links[link.id];
        if (res && res.state === 'pump_off_check') offHours.push(step.hour);
      }
      if (offHours.length > 0) {
        alerts.push({
          id: `pump-off-${link.id}`,
          severity: 'info',
          elementId: link.id,
          elementName: link.name,
          elementType: 'link',
          title: 'Tắt/Chặn ngược',
          detail: `Xảy ra tại: ${offHours.map((h) => `${h}h`).join(', ')}.`,
          hours: offHours,
          firstHour: offHours[0],
          badgeText: `${offHours.length} bước`,
        });
      }
    }
  }

  // Sort: errors first, then warnings, then info
  const rank: Record<string, number> = { error: 0, warning: 1, info: 2 };
  alerts.sort((a, b) => rank[a.severity] - rank[b.severity]);
  return alerts;
}

/**
 * Chạy mô phỏng thủy lực 24 giờ (EPS) hỗ trợ DDA và PDA.
 */
export function runEpsSimulation(
  network: HydraulicNetwork,
  options?: {
    pumpOverrides?: Record<string, number[]>;
    prvOverrides?: Record<string, number[]>;
    tariff?: ElectricityTariff;
    skipAlerts?: boolean;
  }
): SimulationResult {
  const tariff = options?.tariff ?? DEFAULT_TARIFF;
  const tankLevels: Record<string, number> = {};
  network.nodes.forEach((n) => {
    if (n.type === 'tank') {
      tankLevels[n.id] = n.tankInitLevel ?? 5.5;
    }
  });

  const hourly: HourlyStepResult[] = [];
  let totalVolumeSuppliedM3 = 0;
  let totalDemandRequestedM3 = 0;
  let totalLeakageM3 = 0;
  let totalPumpEnergyKwh = 0;
  let dailyElectricityCostVnd = 0;
  let minP24 = Infinity;
  let maxP24 = -Infinity;
  let sumAvgP = 0;
  let maxV24 = 0;

  let totalChecks = 0;
  let passedChecks = 0;

  for (let hour = 0; hour < 24; hour++) {
    const { step, tankNetInflowsM3s } = solveSingleHour(
      network,
      hour,
      tankLevels,
      network.solverMode,
      options?.pumpOverrides,
      options?.prvOverrides
    );
    hourly.push(step);

    // Update KPI accumulators
    totalVolumeSuppliedM3 += step.summary.totalDemandActual * 3.6; // L/s * 3600s / 1000
    totalDemandRequestedM3 += step.summary.totalDemandRequested * 3.6;
    totalLeakageM3 += step.summary.totalLeakage * 3.6;
    totalPumpEnergyKwh += step.summary.totalPumpPowerKw;
    dailyElectricityCostVnd += step.summary.totalPumpPowerKw * getTariffForHour(hour, tariff);

    minP24 = Math.min(minP24, step.summary.minPressure);
    maxP24 = Math.max(maxP24, step.summary.maxPressure);
    sumAvgP += step.summary.avgPressure;

    Object.values(step.links).forEach((lr) => {
      if (Math.abs(lr.flow) > 0.01) maxV24 = Math.max(maxV24, lr.velocity);
    });

    // Check TCVN compliance per junction-hour
    for (const node of network.nodes) {
      if (node.type !== 'junction') continue;
      const nr = step.nodes[node.id];
      if (!nr) continue;
      totalChecks++;
      const reqP = node.requiredPressure > 0 ? node.requiredPressure : network.tcvn.minPressure;
      if (nr.pressure >= reqP && nr.pressure <= network.tcvn.maxPressure) {
        passedChecks++;
      }
    }

    // Advance tank levels by 1 hour (3600s)
    for (const node of network.nodes) {
      if (node.type !== 'tank') continue;
      const d = Math.max(node.tankDiameter ?? 10, 1);
      const area = Math.PI * Math.pow(d / 2, 2);
      const dV = (tankNetInflowsM3s[node.id] ?? 0) * 3600;
      const minLvl = node.tankMinLevel ?? 1.0;
      const maxLvl = node.tankMaxLevel ?? 12.0;
      tankLevels[node.id] = Math.min(maxLvl, Math.max(minLvl, tankLevels[node.id] + dV / area));
    }
  }

  const alerts = options?.skipAlerts ? [] : buildAlerts(network, hourly);

  return {
    timestamp: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
    solverMode: network.solverMode,
    hourly,
    alerts,
    kpis: {
      totalVolumeSuppliedM3,
      totalDemandRequestedM3,
      totalLeakageM3,
      totalPumpEnergyKwh,
      dailyElectricityCostVnd,
      minPressureAll24h: isFinite(minP24) ? minP24 : 0,
      avgPressureAll24h: sumAvgP / 24,
      maxPressureAll24h: isFinite(maxP24) ? maxP24 : 0,
      maxVelocityAll24h: maxV24,
      tcvnCompliancePct: totalChecks > 0 ? (passedChecks / totalChecks) * 100 : 100,
      pdaSatisfactionPct:
        totalDemandRequestedM3 > 0
          ? Math.min(100, (totalVolumeSuppliedM3 / totalDemandRequestedM3) * 100)
          : 100,
    },
  };
}
