import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Play, RotateCcw, Square, TrendingDown } from 'lucide-react';
import { DEFAULT_TARIFF, getTariffForHour } from '../engine/hydraulicSolver';
import { runPsoOptimization } from '../engine/psoOptimizer';
import {
  HydraulicNetwork,
  PsoConfig,
  PsoIterationPoint,
  PsoResult,
  SimulationResult,
} from '../types/hydraulic';
import { formatVnd } from '../utils/hydraulicColors';

interface PsoOptimizationViewProps {
  network: HydraulicNetwork;
  baselineSimulation: SimulationResult | null;
  onApplyOptimizedSchedules: (
    pumpSchedules: Record<string, number[]>,
    prvSchedules: Record<string, number[]>,
    optimizedSim: SimulationResult
  ) => void;
  onResetSchedules: () => void;
}

export const PsoOptimizationView: React.FC<PsoOptimizationViewProps> = ({
  network,
  baselineSimulation,
  onApplyOptimizedSchedules,
  onResetSchedules,
}) => {
  const pumps = network.links.filter((l) => l.type === 'pump');
  const prvs = network.links.filter((l) => l.type === 'prv');

  const [config, setConfig] = useState<PsoConfig>({
    swarmSize: 22,
    maxIterations: 35,
    inertiaWeight: 0.72,
    cognitiveCoeff: 1.49,
    socialCoeff: 1.49,
    controlBlockHours: 3,
    optimizePumpIds: pumps.map((p) => p.id),
    optimizePrvIds: prvs.map((v) => v.id),
    pumpSpeedMin: 0.72,
    pumpSpeedMax: 1.12,
    prvSettingMin: 14,
    prvSettingMax: 34,
    electricityWeight: 1.0,
    leakageWeight: 1.0,
    penaltyWeight: 4500,
    tariff: { ...DEFAULT_TARIFF },
  });

  // Keep selected pump/PRV IDs synced when switching networks
  useEffect(() => {
    setConfig((prev) => ({
      ...prev,
      optimizePumpIds: network.links.filter((l) => l.type === 'pump').map((p) => p.id),
      optimizePrvIds: network.links.filter((l) => l.type === 'prv').map((v) => v.id),
    }));
    setPsoResult(null);
    setLiveHistory([]);
  }, [network.name, network.links.length]);

  const [isRunning, setIsRunning] = useState(false);
  const [liveHistory, setLiveHistory] = useState<PsoIterationPoint[]>([]);
  const [psoResult, setPsoResult] = useState<PsoResult | null>(null);
  const [appliedBanner, setAppliedBanner] = useState(false);
  const stopFlagRef = useRef(false);

  const togglePump = (id: string) => {
    setConfig((prev) => ({
      ...prev,
      optimizePumpIds: prev.optimizePumpIds.includes(id)
        ? prev.optimizePumpIds.filter((x) => x !== id)
        : [...prev.optimizePumpIds, id],
    }));
  };

  const togglePrv = (id: string) => {
    setConfig((prev) => ({
      ...prev,
      optimizePrvIds: prev.optimizePrvIds.includes(id)
        ? prev.optimizePrvIds.filter((x) => x !== id)
        : [...prev.optimizePrvIds, id],
    }));
  };

  const handleStartPso = async () => {
    if (isRunning) return;
    stopFlagRef.current = false;
    setIsRunning(true);
    setAppliedBanner(false);
    setPsoResult(null);
    setLiveHistory([]);

    const result = await runPsoOptimization(network, config, {
      onIteration: (pt) => {
        setLiveHistory((prev) => [...prev, pt]);
      },
      shouldStop: () => stopFlagRef.current,
    });

    setPsoResult(result);
    setIsRunning(false);
  };

  const handleStopPso = () => {
    stopFlagRef.current = true;
  };

  const handleApply = () => {
    if (!psoResult) return;
    onApplyOptimizedSchedules(
      psoResult.optimizedPumpSchedules,
      psoResult.optimizedPrvSchedules,
      psoResult.optimizedSimulation
    );
    setAppliedBanner(true);
  };

  const baseKpis = psoResult?.baselineKpis ?? baselineSimulation?.kpis;
  const optKpis = psoResult?.optimizedKpis;

  const costSavingsPct =
    baseKpis && optKpis && baseKpis.dailyElectricityCostVnd > 0
      ? ((baseKpis.dailyElectricityCostVnd - optKpis.dailyElectricityCostVnd) /
          baseKpis.dailyElectricityCostVnd) *
        100
      : 0;
  const leakSavingsPct =
    baseKpis && optKpis && baseKpis.totalLeakageM3 > 0
      ? ((baseKpis.totalLeakageM3 - optKpis.totalLeakageM3) / baseKpis.totalLeakageM3) * 100
      : 0;

  // Render convergence SVG chart
  const renderConvergenceChart = () => {
    const data = psoResult ? psoResult.history : liveHistory;
    if (data.length === 0) {
      return (
        <div className="h-56 flex items-center justify-center border border-slate-800 rounded bg-[#0B111E] text-xs text-slate-400">
          Nhấn "Chạy Tối Ưu PSO" để quan sát đường hội tụ bầy đàn theo thời gian thực.
        </div>
      );
    }

    const w = 720;
    const h = 215;
    const padL = 62;
    const padR = 20;
    const padT = 18;
    const padB = 28;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const allVals = data.flatMap((d) => [d.bestFitness, d.avgFitness]);
    const minY = Math.min(...allVals);
    const maxY = Math.max(...allVals);
    const span = Math.max(maxY - minY, 1);

    const toPt = (idx: number, val: number) => {
      const x =
        data.length === 1
          ? padL + plotW / 2
          : padL + (idx / Math.max(data.length - 1, 1)) * plotW;
      const y = padT + (1 - (val - minY) / span) * plotH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    };

    const bestPath = data
      .map((d, i) => `${i === 0 ? 'M' : 'L'} ${toPt(i, d.bestFitness)}`)
      .join(' ');
    const avgPath = data
      .map((d, i) => `${i === 0 ? 'M' : 'L'} ${toPt(i, d.avgFitness)}`)
      .join(' ');

    return (
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-56 bg-[#0B111E] rounded border border-slate-800">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const gy = padT + t * plotH;
          const gVal = maxY - t * span;
          return (
            <g key={t}>
              <line x1={padL} y1={gy} x2={w - padR} y2={gy} stroke="#1E293B" strokeWidth={0.8} />
              <text
                x={padL - 6}
                y={gy + 3}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-mono"
              >
                {gVal >= 1000 ? `${(gVal / 1000).toFixed(1)}k` : gVal.toFixed(1)}
              </text>
            </g>
          );
        })}

        <path
          d={avgPath}
          fill="none"
          stroke="#F59E0B"
          strokeWidth={1.6}
          strokeDasharray="5 3"
          opacity={0.8}
        />
        <path d={bestPath} fill="none" stroke="#06B6D4" strokeWidth={2.4} />

        <text x={padL} y={h - 8} className="fill-slate-500 text-[10px] font-mono">
          Vòng 1
        </text>
        <text x={w - padR} y={h - 8} textAnchor="end" className="fill-slate-500 text-[10px] font-mono">
          Vòng {data[data.length - 1].iteration} / {config.maxIterations}
        </text>
      </svg>
    );
  };

  const canRun = config.optimizePumpIds.length + config.optimizePrvIds.length > 0;

  return (
    <div className="flex-1 overflow-y-auto p-5 bg-[#090D16]">
      <div className="max-w-[1380px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Config Column */}
        <div className="lg:col-span-4 rounded-md border border-slate-800 bg-[#111827] p-4 space-y-4">
          <div className="border-b border-slate-800 pb-3">
            <h2 className="text-base font-semibold text-slate-100">
              Cấu hình Tối ưu Bầy đàn (PSO)
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Tìm lịch điều khiển biến tần trạm bơm & áp lực đặt PRV 24h tối ưu chi phí điện và giảm thất thoát rò rỉ.
            </p>
          </div>

          {/* Decision Variables */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-200">
              1. Biến quyết định tham gia tối ưu
            </div>
            {pumps.length === 0 && prvs.length === 0 ? (
              <div className="text-xs text-amber-400 bg-amber-500/10 border border-amber-500/30 rounded p-2.5">
                Mạng lưới hiện tại chưa có Trạm bơm hoặc Van giảm áp PRV. Hãy thêm vào bản vẽ ở Tab Mạng lưới.
              </div>
            ) : (
              <div className="space-y-1.5">
                {pumps.map((p) => (
                  <label
                    key={p.id}
                    className="flex items-center justify-between px-2.5 py-1.5 rounded bg-[#0B111E] border border-slate-800 text-xs cursor-pointer"
                  >
                    <span className="font-mono text-amber-300">
                      Bơm {p.name} <span className="text-slate-500">(Tốc độ ω)</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={config.optimizePumpIds.includes(p.id)}
                      onChange={() => togglePump(p.id)}
                      className="accent-cyan-500"
                    />
                  </label>
                ))}
                {prvs.map((v) => (
                  <label
                    key={v.id}
                    className="flex items-center justify-between px-2.5 py-1.5 rounded bg-[#0B111E] border border-slate-800 text-xs cursor-pointer"
                  >
                    <span className="font-mono text-purple-300">
                      Van {v.name} <span className="text-slate-500">(Áp lực đặt m)</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={config.optimizePrvIds.includes(v.id)}
                      onChange={() => togglePrv(v.id)}
                      className="accent-cyan-500"
                    />
                  </label>
                ))}
              </div>
            )}
          </div>

          {/* Control Granularity & Bounds */}
          <div className="space-y-2 border-t border-slate-800 pt-3">
            <div className="text-xs font-semibold text-slate-200">
              2. Giới hạn biến & Độ phân giải 24h
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Chu kỳ điều khiển</label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => setConfig((c) => ({ ...c, controlBlockHours: 3 }))}
                  className={`py-1.5 px-2 rounded text-xs border ${
                    config.controlBlockHours === 3
                      ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-300'
                      : 'bg-[#0B111E] border-slate-800 text-slate-400'
                  }`}
                >
                  8 khung (3h/bước)
                </button>
                <button
                  onClick={() => setConfig((c) => ({ ...c, controlBlockHours: 1 }))}
                  className={`py-1.5 px-2 rounded text-xs border ${
                    config.controlBlockHours === 1
                      ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-300'
                      : 'bg-[#0B111E] border-slate-800 text-slate-400'
                  }`}
                >
                  24 khung (1h/bước)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">ω Bơm Min</label>
                <input
                  type="number"
                  step="0.05"
                  min="0.5"
                  max="1.0"
                  value={config.pumpSpeedMin}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, pumpSpeedMin: parseFloat(e.target.value) || 0.7 }))
                  }
                  className="w-full bg-[#0B111E] border border-slate-700 rounded px-2 py-1 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">ω Bơm Max</label>
                <input
                  type="number"
                  step="0.05"
                  min="0.9"
                  max="1.3"
                  value={config.pumpSpeedMax}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, pumpSpeedMax: parseFloat(e.target.value) || 1.15 }))
                  }
                  className="w-full bg-[#0B111E] border border-slate-700 rounded px-2 py-1 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">PRV Min (m)</label>
                <input
                  type="number"
                  step="1"
                  value={config.prvSettingMin}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, prvSettingMin: parseFloat(e.target.value) || 12 }))
                  }
                  className="w-full bg-[#0B111E] border border-slate-700 rounded px-2 py-1 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">PRV Max (m)</label>
                <input
                  type="number"
                  step="1"
                  value={config.prvSettingMax}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, prvSettingMax: parseFloat(e.target.value) || 35 }))
                  }
                  className="w-full bg-[#0B111E] border border-slate-700 rounded px-2 py-1 text-xs font-mono tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* PSO Hyperparameters */}
          <div className="space-y-2 border-t border-slate-800 pt-3">
            <div className="text-xs font-semibold text-slate-200">3. Tham số Bầy đàn PSO</div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Số hạt (N)</label>
                <input
                  type="number"
                  min="8"
                  max="60"
                  value={config.swarmSize}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      swarmSize: Math.max(8, Math.min(60, parseInt(e.target.value) || 20)),
                    }))
                  }
                  className="w-full bg-[#0B111E] border border-slate-700 rounded px-2 py-1 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Số vòng lặp</label>
                <input
                  type="number"
                  min="10"
                  max="120"
                  value={config.maxIterations}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      maxIterations: Math.max(10, Math.min(120, parseInt(e.target.value) || 35)),
                    }))
                  }
                  className="w-full bg-[#0B111E] border border-slate-700 rounded px-2 py-1 text-xs font-mono tabular-nums"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Quán tính w</label>
                <input
                  type="number"
                  step="0.05"
                  value={config.inertiaWeight}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, inertiaWeight: parseFloat(e.target.value) || 0.72 }))
                  }
                  className="w-full bg-[#0B111E] border border-slate-700 rounded px-2 py-1 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">c1 (Cá nhân)</label>
                <input
                  type="number"
                  step="0.1"
                  value={config.cognitiveCoeff}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, cognitiveCoeff: parseFloat(e.target.value) || 1.49 }))
                  }
                  className="w-full bg-[#0B111E] border border-slate-700 rounded px-2 py-1 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">c2 (Xã hội)</label>
                <input
                  type="number"
                  step="0.1"
                  value={config.socialCoeff}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, socialCoeff: parseFloat(e.target.value) || 1.49 }))
                  }
                  className="w-full bg-[#0B111E] border border-slate-700 rounded px-2 py-1 text-xs font-mono tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* EVN Tariff */}
          <div className="space-y-2 border-t border-slate-800 pt-3">
            <div className="text-xs font-semibold text-slate-200">
              4. Biểu giá điện vận hành (VNĐ/kWh)
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Thấp điểm</label>
                <input
                  type="number"
                  step="50"
                  value={config.tariff.offPeakPrice}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      tariff: { ...c.tariff, offPeakPrice: parseFloat(e.target.value) || 1100 },
                    }))
                  }
                  className="w-full bg-[#0B111E] border border-slate-700 rounded px-2 py-1 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Bình thường</label>
                <input
                  type="number"
                  step="50"
                  value={config.tariff.normalPrice}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      tariff: { ...c.tariff, normalPrice: parseFloat(e.target.value) || 1750 },
                    }))
                  }
                  className="w-full bg-[#0B111E] border border-slate-700 rounded px-2 py-1 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Cao điểm</label>
                <input
                  type="number"
                  step="50"
                  value={config.tariff.peakPrice}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      tariff: { ...c.tariff, peakPrice: parseFloat(e.target.value) || 3150 },
                    }))
                  }
                  className="w-full bg-[#0B111E] border border-slate-700 rounded px-2 py-1 text-xs font-mono tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="pt-2 flex flex-col gap-2">
            {!isRunning ? (
              <button
                onClick={handleStartPso}
                disabled={!canRun}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded bg-cyan-600 hover:bg-cyan-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-semibold transition-colors"
              >
                <Play className="w-4 h-4" />
                Chạy Tối Ưu PSO
              </button>
            ) : (
              <button
                onClick={handleStopPso}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors"
              >
                <Square className="w-4 h-4" />
                Dừng Tối Ưu (Vòng {liveHistory.length}/{config.maxIterations})
              </button>
            )}

            {psoResult && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={handleApply}
                  className="flex items-center justify-center gap-1.5 py-2 px-3 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Áp dụng phương án
                </button>
                <button
                  onClick={() => {
                    onResetSchedules();
                    setAppliedBanner(false);
                  }}
                  className="flex items-center justify-center gap-1.5 py-2 px-3 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs border border-slate-700"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Khôi phục gốc
                </button>
              </div>
            )}

            {appliedBanner && (
              <div className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded px-3 py-2">
                Đã cập nhật lịch bơm & áp lực đặt PRV tối ưu vào sơ đồ mạng lưới chính! Chuyển về Tab Mạng lưới để tua xem 24h.
              </div>
            )}
          </div>
        </div>

        {/* Right Visualization & Results Column */}
        <div className="lg:col-span-8 space-y-5">
          {/* KPI Comparison Strip */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="rounded-md border border-slate-800 bg-[#111827] p-3.5">
              <div className="text-[11px] text-slate-400">Chi phí điện / ngày</div>
              <div className="text-lg font-mono font-bold tabular-nums text-slate-100 mt-1">
                {optKpis
                  ? formatVnd(optKpis.dailyElectricityCostVnd)
                  : baseKpis
                  ? formatVnd(baseKpis.dailyElectricityCostVnd)
                  : '—'}
              </div>
              <div className="text-[11px] font-mono mt-1 text-emerald-400">
                {optKpis && baseKpis
                  ? `Trước: ${formatVnd(baseKpis.dailyElectricityCostVnd)} (${costSavingsPct >= 0 ? '-' : '+'}${Math.abs(costSavingsPct).toFixed(1)}%)`
                  : 'Chờ kết quả PSO'}
              </div>
            </div>

            <div className="rounded-md border border-slate-800 bg-[#111827] p-3.5">
              <div className="text-[11px] text-slate-400">Điện năng tiêu thụ</div>
              <div className="text-lg font-mono font-bold tabular-nums text-slate-100 mt-1">
                {optKpis
                  ? `${optKpis.totalPumpEnergyKwh.toFixed(1)} kWh`
                  : baseKpis
                  ? `${baseKpis.totalPumpEnergyKwh.toFixed(1)} kWh`
                  : '—'}
              </div>
              <div className="text-[11px] font-mono mt-1 text-slate-400">
                {optKpis && baseKpis
                  ? `Gốc: ${baseKpis.totalPumpEnergyKwh.toFixed(1)} kWh`
                  : 'Chu kỳ 24 giờ'}
              </div>
            </div>

            <div className="rounded-md border border-slate-800 bg-[#111827] p-3.5">
              <div className="text-[11px] text-slate-400">Thất thoát rò rỉ (24h)</div>
              <div className="text-lg font-mono font-bold tabular-nums text-slate-100 mt-1">
                {optKpis
                  ? `${optKpis.totalLeakageM3.toFixed(1)} m³`
                  : baseKpis
                  ? `${baseKpis.totalLeakageM3.toFixed(1)} m³`
                  : '—'}
              </div>
              <div className="text-[11px] font-mono mt-1 text-cyan-400">
                {optKpis && baseKpis
                  ? `Giảm ${leakSavingsPct.toFixed(1)}% nhờ hạ áp dư`
                  : 'Emitter theo áp lực'}
              </div>
            </div>

            <div className="rounded-md border border-slate-800 bg-[#111827] p-3.5">
              <div className="text-[11px] text-slate-400">Đạt chuẩn TCVN 33:2006</div>
              <div className="text-lg font-mono font-bold tabular-nums text-slate-100 mt-1">
                {optKpis
                  ? `${optKpis.tcvnCompliancePct.toFixed(1)}%`
                  : baseKpis
                  ? `${baseKpis.tcvnCompliancePct.toFixed(1)}%`
                  : '—'}
              </div>
              <div className="text-[11px] font-mono mt-1 text-slate-400">
                {optKpis
                  ? `P TB: ${optKpis.avgPressureAll24h.toFixed(1)} m · Min ${optKpis.minPressureAll24h.toFixed(1)} m`
                  : baseKpis
                  ? `P TB: ${baseKpis.avgPressureAll24h.toFixed(1)} m`
                  : '—'}
              </div>
            </div>
          </div>

          {/* Convergence Chart */}
          <div className="rounded-md border border-slate-800 bg-[#111827] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TrendingDown className="w-4 h-4 text-cyan-400" />
                <h3 className="text-sm font-semibold text-slate-100">
                  Biểu đồ Hội tụ Hàm mục tiêu PSO
                </h3>
              </div>
              <div className="flex items-center gap-4 text-[11px] font-mono text-slate-400">
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-0.5 bg-cyan-400 inline-block" /> Tốt nhất toàn cục (gBest)
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-0.5 bg-amber-400 inline-block" /> Trung bình bầy đàn
                </span>
                {psoResult && (
                  <span className="text-emerald-400">
                    Thời gian: {(psoResult.elapsedMs / 1000).toFixed(2)}s
                  </span>
                )}
              </div>
            </div>
            {renderConvergenceChart()}
          </div>

          {/* Optimal 24h Schedule Table */}
          <div className="rounded-md border border-slate-800 bg-[#111827] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-100">
                Lịch trình Vận hành Tối ưu 24 Giờ (Bơm biến tần & Van PRV)
              </h3>
              <span className="text-xs font-mono text-slate-400">
                {psoResult
                  ? `${config.optimizePumpIds.length} bơm · ${config.optimizePrvIds.length} PRV`
                  : 'Chưa có lịch tối ưu'}
              </span>
            </div>

            {!psoResult ? (
              <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded">
                Chạy tối ưu hóa PSO để tạo bảng lịch trình điều khiển tối ưu 24 giờ cho từng trạm bơm và van giảm áp.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs font-mono tabular-nums border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 text-left">
                      <th className="py-2 pr-3">Khung giờ</th>
                      <th className="py-2 px-2">Biểu giá điện</th>
                      {config.optimizePumpIds.map((pid) => (
                        <th key={pid} className="py-2 px-2 text-right text-amber-300">
                          {pid} (ω)
                        </th>
                      ))}
                      {config.optimizePrvIds.map((vid) => (
                        <th key={vid} className="py-2 px-2 text-right text-purple-300">
                          {vid} (m)
                        </th>
                      ))}
                      <th className="py-2 px-2 text-right">P TB (m)</th>
                      <th className="py-2 px-2 text-right">Công suất (kW)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Array.from({ length: 24 }, (_, hour) => {
                      const price = getTariffForHour(hour, config.tariff);
                      const tariffLabel =
                        price === config.tariff.peakPrice
                          ? 'Cao điểm'
                          : price === config.tariff.offPeakPrice
                          ? 'Thấp điểm'
                          : 'Bình thường';
                      const step = psoResult.optimizedSimulation.hourly[hour];
                      return (
                        <tr
                          key={hour}
                          className="border-b border-slate-800/60 hover:bg-slate-800/30 text-slate-300"
                        >
                          <td className="py-1.5 pr-3 font-semibold text-cyan-400">
                            {String(hour).padStart(2, '0')}:00
                          </td>
                          <td
                            className={`py-1.5 px-2 ${
                              tariffLabel === 'Cao điểm'
                                ? 'text-rose-400'
                                : tariffLabel === 'Thấp điểm'
                                ? 'text-emerald-400'
                                : 'text-slate-400'
                            }`}
                          >
                            {tariffLabel}
                          </td>
                          {config.optimizePumpIds.map((pid) => (
                            <td key={pid} className="py-1.5 px-2 text-right text-amber-200">
                              {(psoResult.optimizedPumpSchedules[pid]?.[hour] ?? 1).toFixed(2)}
                            </td>
                          ))}
                          {config.optimizePrvIds.map((vid) => (
                            <td key={vid} className="py-1.5 px-2 text-right text-purple-200">
                              {(psoResult.optimizedPrvSchedules[vid]?.[hour] ?? 22).toFixed(1)}
                            </td>
                          ))}
                          <td className="py-1.5 px-2 text-right">
                            {step?.summary.avgPressure.toFixed(2)}
                          </td>
                          <td className="py-1.5 px-2 text-right">
                            {step?.summary.totalPumpPowerKw.toFixed(1)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
