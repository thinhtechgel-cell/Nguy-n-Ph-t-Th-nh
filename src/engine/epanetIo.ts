import { DEFAULT_PATTERNS, SAMPLE_NETWORK_URBAN_DMA } from '../data/sampleNetworks';
import {
  HydraulicLink,
  HydraulicNetwork,
  HydraulicNode,
  PumpCurve,
  SimulationResult,
  TimePattern,
} from '../types/hydraulic';

/**
 * Phân tích cú pháp file EPANET .INP thành mô hình HydraulicNetwork
 */
export function parseEpanetInp(inpText: string, fileName?: string): HydraulicNetwork {
  const lines = inpText.split(/\r?\n/);
  let currentSection = '';

  const nodesMap = new Map<string, HydraulicNode>();
  const links: HydraulicLink[] = [];
  const patternsMap = new Map<string, number[]>();
  const curvesRaw = new Map<string, Array<{ x: number; y: number }>>();
  let titleText = fileName?.replace(/\.inp$/i, '') || 'Mạng lưới nhập từ EPANET INP';

  const cleanLine = (line: string) => {
    const semiIdx = line.indexOf(';');
    const noComment = semiIdx >= 0 ? line.slice(0, semiIdx) : line;
    return noComment.trim();
  };

  for (const rawLine of lines) {
    const line = cleanLine(rawLine);
    if (!line) continue;

    if (line.startsWith('[') && line.endsWith(']')) {
      currentSection = line.slice(1, -1).toUpperCase().trim();
      continue;
    }

    const parts = line.split(/\s+/);

    if (currentSection === 'TITLE') {
      titleText = line;
    } else if (currentSection === 'JUNCTIONS') {
      const [id, elevStr, demStr, pat] = parts;
      if (!id) continue;
      nodesMap.set(id, {
        id,
        name: id,
        type: 'junction',
        x: 200 + nodesMap.size * 80,
        y: 300,
        elevation: parseFloat(elevStr) || 0,
        designElevation: parseFloat(elevStr) || 0,
        baseDemand: parseFloat(demStr) || 0,
        patternId: pat || 'SH_24H',
        emitterCoeff: 0,
        requiredPressure: 14,
      });
    } else if (currentSection === 'RESERVOIRS') {
      const [id, headStr] = parts;
      if (!id) continue;
      const head = parseFloat(headStr) || 20;
      nodesMap.set(id, {
        id,
        name: id,
        type: 'reservoir',
        x: 120,
        y: 300,
        elevation: head,
        baseDemand: 0,
        patternId: 'CONST_1',
        emitterCoeff: 0,
        requiredPressure: 0,
        reservoirHead: head,
      });
    } else if (currentSection === 'TANKS') {
      const [id, elevStr, initStr, minStr, maxStr, diamStr] = parts;
      if (!id) continue;
      nodesMap.set(id, {
        id,
        name: id,
        type: 'tank',
        x: 500,
        y: 500,
        elevation: parseFloat(elevStr) || 35,
        baseDemand: 0,
        patternId: 'CONST_1',
        emitterCoeff: 0,
        requiredPressure: 0,
        tankInitLevel: parseFloat(initStr) || 5,
        tankMinLevel: parseFloat(minStr) || 1,
        tankMaxLevel: parseFloat(maxStr) || 10,
        tankDiameter: parseFloat(diamStr) || 12,
      });
    } else if (currentSection === 'PIPES') {
      const [id, n1, n2, lenStr, diamStr, roughStr, , statusStr] = parts;
      if (!id || !n1 || !n2) continue;
      links.push({
        id,
        name: id,
        type: 'pipe',
        fromId: n1,
        toId: n2,
        vertices: [],
        length: parseFloat(lenStr) || 100,
        diameter: parseFloat(diamStr) || 200,
        roughness: parseFloat(roughStr) || 120,
        status: statusStr?.toUpperCase() === 'CLOSED' ? 'closed' : 'open',
      });
    } else if (currentSection === 'PUMPS') {
      const [id, n1, n2, ...rest] = parts;
      if (!id || !n1 || !n2) continue;
      let curveId = 'C_BOM1';
      let speed = 1.0;
      for (let i = 0; i < rest.length - 1; i++) {
        if (rest[i].toUpperCase() === 'HEAD') curveId = rest[i + 1];
        if (rest[i].toUpperCase() === 'SPEED') speed = parseFloat(rest[i + 1]) || 1.0;
      }
      links.push({
        id,
        name: id,
        type: 'pump',
        fromId: n1,
        toId: n2,
        vertices: [],
        length: 50,
        diameter: 300,
        roughness: 130,
        status: 'open',
        pumpCurveId: curveId,
        pumpSpeed: speed,
        pumpSchedule24h: Array(24).fill(speed),
      });
    } else if (currentSection === 'VALVES') {
      const [id, n1, n2, diamStr, typeStr, settingStr] = parts;
      if (!id || !n1 || !n2) continue;
      const setVal = parseFloat(settingStr) || 22;
      links.push({
        id,
        name: typeStr?.toUpperCase() === 'PRV' && !id.includes('PRV') ? `${id}(PRV)` : id,
        type: 'prv',
        fromId: n1,
        toId: n2,
        vertices: [],
        length: 35,
        diameter: parseFloat(diamStr) || 150,
        roughness: 130,
        status: 'open',
        prvSetting: setVal,
        prvSchedule24h: Array(24).fill(setVal),
      });
    } else if (currentSection === 'PATTERNS') {
      const [id, ...vals] = parts;
      if (!id) continue;
      const arr = patternsMap.get(id) ?? [];
      vals.forEach((v) => {
        const num = parseFloat(v);
        if (!isNaN(num)) arr.push(num);
      });
      patternsMap.set(id, arr);
    } else if (currentSection === 'CURVES') {
      const [id, xStr, yStr] = parts;
      if (!id) continue;
      const arr = curvesRaw.get(id) ?? [];
      const x = parseFloat(xStr);
      const y = parseFloat(yStr);
      if (!isNaN(x) && !isNaN(y)) arr.push({ x, y });
      curvesRaw.set(id, arr);
    } else if (currentSection === 'EMITTERS') {
      const [id, cStr] = parts;
      const node = nodesMap.get(id);
      if (node) node.emitterCoeff = parseFloat(cStr) || 0;
    } else if (currentSection === 'COORDINATES') {
      const [id, xStr, yStr] = parts;
      const node = nodesMap.get(id);
      if (node) {
        const x = parseFloat(xStr);
        const y = parseFloat(yStr);
        if (!isNaN(x) && !isNaN(y)) {
          node.x = x;
          node.y = -y; // Invert Y from CAD mathematical axes to SVG screen axes
        }
      }
    }
  }

  // Normalize coordinates into [100..1100, 120..620] canvas space
  const nodes = Array.from(nodesMap.values());
  if (nodes.length > 0) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    nodes.forEach((n) => {
      minX = Math.min(minX, n.x);
      maxX = Math.max(maxX, n.x);
      minY = Math.min(minY, n.y);
      maxY = Math.max(maxY, n.y);
    });
    const spanX = Math.max(maxX - minX, 1);
    const spanY = Math.max(maxY - minY, 1);
    const scale = Math.min(920 / spanX, 480 / spanY);
    nodes.forEach((n) => {
      n.x = Math.round(140 + (n.x - minX) * scale);
      n.y = Math.round(130 + (n.y - minY) * scale);
    });
  }

  const patterns: TimePattern[] = [...DEFAULT_PATTERNS];
  patternsMap.forEach((mults, id) => {
    const padded = Array.from({ length: 24 }, (_, idx) => mults[idx % mults.length] ?? 1);
    const existingIdx = patterns.findIndex((p) => p.id === id);
    const patObj: TimePattern = {
      id,
      name: id,
      description: 'Nhập từ tệp .INP',
      multipliers: padded,
    };
    if (existingIdx >= 0) patterns[existingIdx] = patObj;
    else patterns.push(patObj);
  });

  const curves: PumpCurve[] = [...SAMPLE_NETWORK_URBAN_DMA.curves];
  curvesRaw.forEach((pts, id) => {
    if (pts.length === 0) return;
    const mid = pts[Math.floor(pts.length / 2)];
    const shutoff = pts[0].y > mid.y ? pts[0].y : mid.y * 1.25;
    const existingIdx = curves.findIndex((c) => c.id === id);
    const curveObj: PumpCurve = {
      id,
      name: id,
      shutoffHead: shutoff,
      designFlow: Math.max(mid.x, 10),
      designHead: Math.max(mid.y, 10),
      maxFlow: Math.max(pts[pts.length - 1].x, mid.x * 1.8),
      peakEfficiency: 0.8,
    };
    if (existingIdx >= 0) curves[existingIdx] = curveObj;
    else curves.push(curveObj);
  });

  return {
    name: titleText,
    description: 'Mạng lưới nhập từ tệp chuẩn EPANET (.INP)',
    nodes,
    links,
    patterns,
    curves,
    tcvn: { ...SAMPLE_NETWORK_URBAN_DMA.tcvn },
    solverMode: 'DDA',
  };
}

/**
 * Xuất mô hình mạng lưới sang định dạng chuẩn EPANET 2.2 .INP
 */
export function exportToEpanetInp(network: HydraulicNetwork): string {
  const lines: string[] = [];
  lines.push('[TITLE]');
  lines.push(network.name);
  lines.push('');

  lines.push('[JUNCTIONS]');
  lines.push(';ID\tElev\tDemand\tPattern');
  network.nodes
    .filter((n) => n.type === 'junction')
    .forEach((n) => {
      lines.push(`${n.id}\t${n.elevation}\t${n.baseDemand}\t${n.patternId}`);
    });
  lines.push('');

  lines.push('[RESERVOIRS]');
  lines.push(';ID\tHead');
  network.nodes
    .filter((n) => n.type === 'reservoir')
    .forEach((n) => {
      lines.push(`${n.id}\t${n.reservoirHead ?? n.elevation}`);
    });
  lines.push('');

  lines.push('[TANKS]');
  lines.push(';ID\tElevation\tInitLevel\tMinLevel\tMaxLevel\tDiameter\tMinVol');
  network.nodes
    .filter((n) => n.type === 'tank')
    .forEach((n) => {
      lines.push(
        `${n.id}\t${n.elevation}\t${n.tankInitLevel ?? 5}\t${n.tankMinLevel ?? 1}\t${n.tankMaxLevel ?? 10}\t${n.tankDiameter ?? 12}\t0`
      );
    });
  lines.push('');

  lines.push('[PIPES]');
  lines.push(';ID\tNode1\tNode2\tLength\tDiameter\tRoughness\tMinorLoss\tStatus');
  network.links
    .filter((l) => l.type === 'pipe')
    .forEach((l) => {
      lines.push(
        `${l.id}\t${l.fromId}\t${l.toId}\t${l.length}\t${l.diameter}\t${l.roughness}\t${l.minorLoss ?? 0}\t${l.status === 'closed' ? 'Closed' : 'Open'}`
      );
    });
  lines.push('');

  lines.push('[PUMPS]');
  lines.push(';ID\tNode1\tNode2\tParameters');
  network.links
    .filter((l) => l.type === 'pump')
    .forEach((l) => {
      lines.push(
        `${l.id}\t${l.fromId}\t${l.toId}\tHEAD ${l.pumpCurveId ?? 'C_BOM1'}\tSPEED ${l.pumpSpeed ?? 1.0}`
      );
    });
  lines.push('');

  lines.push('[VALVES]');
  lines.push(';ID\tNode1\tNode2\tDiameter\tType\tSetting\tMinorLoss');
  network.links
    .filter((l) => l.type === 'prv')
    .forEach((l) => {
      lines.push(`${l.id}\t${l.fromId}\t${l.toId}\t${l.diameter}\tPRV\t${l.prvSetting ?? 22}\t0`);
    });
  lines.push('');

  lines.push('[EMITTERS]');
  lines.push(';Junction\tCoefficient');
  network.nodes
    .filter((n) => n.type === 'junction' && n.emitterCoeff > 0)
    .forEach((n) => {
      lines.push(`${n.id}\t${n.emitterCoeff}`);
    });
  lines.push('');

  lines.push('[CURVES]');
  lines.push(';ID\tX-Value\tY-Value');
  network.curves.forEach((c) => {
    lines.push(`${c.id}\t0\t${c.shutoffHead}`);
    lines.push(`${c.id}\t${c.designFlow}\t${c.designHead}`);
    lines.push(`${c.id}\t${c.maxFlow}\t0`);
  });
  lines.push('');

  lines.push('[PATTERNS]');
  lines.push(';ID\tMultipliers');
  network.patterns.forEach((p) => {
    for (let i = 0; i < 24; i += 6) {
      lines.push(`${p.id}\t${p.multipliers.slice(i, i + 6).join('\t')}`);
    }
  });
  lines.push('');

  lines.push('[COORDINATES]');
  lines.push(';Node\tX-Coord\tY-Coord');
  network.nodes.forEach((n) => {
    lines.push(`${n.id}\t${n.x.toFixed(1)}\t${(-n.y).toFixed(1)}`);
  });
  lines.push('');
  lines.push('[END]');

  return lines.join('\n');
}

export function exportSimulationCsv(
  network: HydraulicNetwork,
  sim: SimulationResult
): string {
  const rows: string[] = [];
  rows.push(
    'Gio,Loai,Ma,Ten,CaoDo_Hoac_ChieuDai,ApLuc_m_Hoac_VanToc_ms,CotAp_m_Hoac_TonThat_m,LuuLuong_Ls,TrangThai'
  );
  for (const step of sim.hourly) {
    for (const node of network.nodes) {
      const nr = step.nodes[node.id];
      if (!nr) continue;
      rows.push(
        `${step.hour}h,Nut,${node.id},"${node.name}",${node.elevation},${nr.pressure.toFixed(2)},${nr.head.toFixed(2)},${nr.demandActual.toFixed(2)},${node.type}`
      );
    }
    for (const link of network.links) {
      const lr = step.links[link.id];
      if (!lr) continue;
      rows.push(
        `${step.hour}h,Doan,${link.id},"${link.name}",${link.length},${lr.velocity.toFixed(3)},${lr.headloss.toFixed(2)},${lr.flow.toFixed(2)},${lr.state}`
      );
    }
  }
  return '\uFEFF' + rows.join('\n');
}

export function downloadTextFile(content: string, filename: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
