import React, { useMemo, useState } from 'react';
import { Download, BarChart3 } from 'lucide-react';
import { exportSimulationCsv, downloadTextFile } from '../engine/epanetIo';
import { HydraulicNetwork, SimulationResult } from '../types/hydraulic';
import { formatVnd } from '../utils/hydraulicColors';

interface AnalyticsViewProps {
  network: HydraulicNetwork;
  simulation: SimulationResult | null;
  currentHour: number;
  onSelectHour: (h: number) => void;
}

const SERIES_COLORS = ['#06B6D4', '#10B981', '#F59E0B', '#A855F7', '#EF4444'];

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  network,
  simulation,
  currentHour,
  onSelectHour,
}) => {
  const [tableScope, setTableScope] = useState<'nodes' | 'links'>('nodes');
  const [chartType, setChartType] = useState<'pressure' | 'velocity' | 'system'>('pressure');

  const junctions = useMemo(
    () => network.nodes.filter((n) => n.type === 'junction'),
    [network.nodes]
  );
  const pipes = useMemo(
    () => network.links.filter((l) => l.type === 'pipe'),
    [network.links]
  );

  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>(() =>
    junctions.slice(0, 4).map((j) => j.id)
  );
  const [selectedLinkIds, setSelectedLinkIds] = useState<string[]>(() =>
    pipes.slice(0, 4).map((p) => p.id)
  );

  const activeNodeIds = selectedNodeIds.filter((id) => junctions.some((j) => j.id === id));
  const activeLinkIds = selectedLinkIds.filter((id) => pipes.some((p) => p.id === id));

  const toggleSeriesId = (id: string, isNode: boolean) => {
    if (isNode) {
      setSelectedNodeIds((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev.slice(-4), id]
      );
    } else {
      setSelectedLinkIds((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev.slice(-4), id]
      );
    }
  };

  if (!simulation) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[#090D16] p-8 text-sm text-slate-400">
        Chưa có dữ liệu mô phỏng. Hãy nhấn "Chạy Thủy Lực (F9)" để tạo bảng số liệu và biểu đồ 24 giờ.
      </div>
    );
  }

  const kpis = simulation.kpis;
  const step = simulation.hourly[currentHour] ?? simulation.hourly[0];

  // Render Multi-Series SVG Chart
  const renderMultiChart = () => {
    const w = 880;
    const h = 250;
    const padL = 54;
    const padR = 24;
    const padT = 18;
    const padB = 28;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    interface SeriesData {
      label: string;
      color: string;
      values: number[];
    }

    const seriesList: SeriesData[] = [];
    if (chartType === 'pressure') {
      const ids = activeNodeIds.length > 0 ? activeNodeIds : junctions.slice(0, 3).map((j) => j.id);
      ids.forEach((id, idx) => {
        const node = network.nodes.find((n) => n.id === id);
        seriesList.push({
          label: node?.name ?? id,
          color: SERIES_COLORS[idx % SERIES_COLORS.length],
          values: simulation.hourly.map((s) => s.nodes[id]?.pressure ?? 0),
        });
      });
    } else if (chartType === 'velocity') {
      const ids = activeLinkIds.length > 0 ? activeLinkIds : pipes.slice(0, 3).map((p) => p.id);
      ids.forEach((id, idx) => {
        const link = network.links.find((l) => l.id === id);
        seriesList.push({
          label: link?.name ?? id,
          color: SERIES_COLORS[idx % SERIES_COLORS.length],
          values: simulation.hourly.map((s) => s.links[id]?.velocity ?? 0),
        });
      });
    } else {
      seriesList.push({
        label: 'Nhu cầu yêu cầu (L/s)',
        color: '#38BDF8',
        values: simulation.hourly.map((s) => s.summary.totalDemandRequested),
      });
      seriesList.push({
        label: 'Lưu lượng cấp thực (L/s)',
        color: '#10B981',
        values: simulation.hourly.map((s) => s.summary.totalDemandActual),
      });
      seriesList.push({
        label: 'Công suất bơm (kW)',
        color: '#F59E0B',
        values: simulation.hourly.map((s) => s.summary.totalPumpPowerKw),
      });
    }

    const allVals = seriesList.flatMap((s) => s.values);
    const minY = Math.min(0, ...allVals);
    const maxY = Math.max(1, ...allVals) * 1.08;
    const span = Math.max(maxY - minY, 1);

    const xForHr = (hr: number) => padL + (hr / 23) * plotW;
    const yForVal = (val: number) => padT + (1 - (val - minY) / span) * plotH;

    return (
      <div className="space-y-2.5">
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-64 bg-[#0B111E] rounded border border-slate-800">
          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
            const gy = padT + t * plotH;
            const gVal = maxY - t * span;
            return (
              <g key={t}>
                <line x1={padL} y1={gy} x2={w - padR} y2={gy} stroke="#1E293B" strokeWidth={0.8} />
                <text
                  x={padL - 8}
                  y={gy + 3}
                  textAnchor="end"
                  className="fill-slate-400 text-[10px] font-mono"
                >
                  {gVal.toFixed(1)}
                </text>
              </g>
            );
          })}

          {/* TCVN Reference Lines for Pressure */}
          {chartType === 'pressure' && (
            <>
              <line
                x1={padL}
                y1={yForVal(network.tcvn.minPressure)}
                x2={w - padR}
                y2={yForVal(network.tcvn.minPressure)}
                stroke="#F59E0B"
                strokeWidth={1}
                strokeDasharray="4 4"
                opacity={0.65}
              />
              <line
                x1={padL}
                y1={yForVal(network.tcvn.maxPressure)}
                x2={w - padR}
                y2={yForVal(network.tcvn.maxPressure)}
                stroke="#EF4444"
                strokeWidth={1}
                strokeDasharray="4 4"
                opacity={0.65}
              />
            </>
          )}

          {/* Selected hour marker */}
          <line
            x1={xForHr(currentHour)}
            y1={padT}
            x2={xForHr(currentHour)}
            y2={padT + plotH}
            stroke="#06B6D4"
            strokeWidth={1.2}
            strokeDasharray="3 3"
          />

          {seriesList.map((s) => {
            const d = s.values
              .map((v, hr) => `${hr === 0 ? 'M' : 'L'} ${xForHr(hr).toFixed(1)} ${yForVal(v).toFixed(1)}`)
              .join(' ');
            return (
              <g key={s.label}>
                <path d={d} fill="none" stroke={s.color} strokeWidth={2.2} />
                <circle
                  cx={xForHr(currentHour)}
                  cy={yForVal(s.values[currentHour] ?? 0)}
                  r={3.5}
                  fill={s.color}
                  stroke="#090D16"
                  strokeWidth={1.5}
                />
              </g>
            );
          })}

          {[0, 3, 6, 9, 12, 15, 18, 21, 23].map((hr) => (
            <text
              key={hr}
              x={xForHr(hr)}
              y={h - 8}
              textAnchor="middle"
              className="fill-slate-400 text-[10px] font-mono cursor-pointer hover:fill-cyan-300"
              onClick={() => onSelectHour(hr)}
            >
              {hr}h
            </text>
          ))}
        </svg>

        <div className="flex flex-wrap items-center gap-4 text-xs font-mono">
          {seriesList.map((s) => (
            <span key={s.label} className="flex items-center gap-1.5 text-slate-300">
              <span className="w-3 h-0.5 inline-block" style={{ backgroundColor: s.color }} />
              {s.label}: <strong className="text-slate-100">{(s.values[currentHour] ?? 0).toFixed(2)}</strong>
            </span>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#090D16] p-5">
      <div className="max-w-[1380px] mx-auto space-y-5">
        {/* KPI Strip */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <div className="rounded-md border border-slate-800 bg-[#111827] p-3.5">
            <div className="text-[11px] text-slate-400">Tổng lượng cấp 24h</div>
            <div className="text-lg font-mono font-bold tabular-nums text-slate-100 mt-1">
              {kpis.totalVolumeSuppliedM3.toFixed(0)} m³
            </div>
            <div className="text-[11px] font-mono text-cyan-400 mt-1">
              Đáp ứng PDA: {kpis.pdaSatisfactionPct.toFixed(1)}%
            </div>
          </div>

          <div className="rounded-md border border-slate-800 bg-[#111827] p-3.5">
            <div className="text-[11px] text-slate-400">Điện năng & Chi phí bơm</div>
            <div className="text-lg font-mono font-bold tabular-nums text-slate-100 mt-1">
              {kpis.totalPumpEnergyKwh.toFixed(1)} kWh
            </div>
            <div className="text-[11px] font-mono text-amber-400 mt-1">
              {formatVnd(kpis.dailyElectricityCostVnd)} / ngày
            </div>
          </div>

          <div className="rounded-md border border-slate-800 bg-[#111827] p-3.5">
            <div className="text-[11px] text-slate-400">Áp lực toàn mạng (24h)</div>
            <div className="text-lg font-mono font-bold tabular-nums text-slate-100 mt-1">
              {kpis.avgPressureAll24h.toFixed(1)} m
            </div>
            <div className="text-[11px] font-mono text-slate-400 mt-1">
              Min {kpis.minPressureAll24h.toFixed(1)} · Max {kpis.maxPressureAll24h.toFixed(1)} m
            </div>
          </div>

          <div className="rounded-md border border-slate-800 bg-[#111827] p-3.5">
            <div className="text-[11px] text-slate-400">Thất thoát rò rỉ (Emitter)</div>
            <div className="text-lg font-mono font-bold tabular-nums text-slate-100 mt-1">
              {kpis.totalLeakageM3.toFixed(1)} m³
            </div>
            <div className="text-[11px] font-mono text-slate-400 mt-1">
              V max: {kpis.maxVelocityAll24h.toFixed(2)} m/s
            </div>
          </div>

          <div className="rounded-md border border-slate-800 bg-[#111827] p-3.5">
            <div className="text-[11px] text-slate-400">Đạt ngưỡng TCVN 33:2006</div>
            <div className="text-lg font-mono font-bold tabular-nums text-emerald-400 mt-1">
              {kpis.tcvnCompliancePct.toFixed(1)}%
            </div>
            <div className="text-[11px] font-mono text-slate-400 mt-1">
              {simulation.alerts.length} cảnh báo 24h
            </div>
          </div>
        </div>

        {/* Multi-Series Chart Card */}
        <div className="rounded-md border border-slate-800 bg-[#111827] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-cyan-400" />
              <h2 className="text-sm font-semibold text-slate-100">
                Biểu đồ Phân tích Thủy lực 24 Giờ ({simulation.solverMode}-EPS)
              </h2>
            </div>

            <div className="flex items-center gap-1.5 bg-[#0B111E] p-1 rounded border border-slate-800">
              <button
                onClick={() => setChartType('pressure')}
                className={`px-3 py-1 rounded text-xs font-medium ${
                  chartType === 'pressure'
                    ? 'bg-cyan-600/20 text-cyan-300 border border-cyan-500/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Áp lực Nút (m)
              </button>
              <button
                onClick={() => setChartType('velocity')}
                className={`px-3 py-1 rounded text-xs font-medium ${
                  chartType === 'velocity'
                    ? 'bg-cyan-600/20 text-cyan-300 border border-cyan-500/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Vận tốc Ống (m/s)
              </button>
              <button
                onClick={() => setChartType('system')}
                className={`px-3 py-1 rounded text-xs font-medium ${
                  chartType === 'system'
                    ? 'bg-cyan-600/20 text-cyan-300 border border-cyan-500/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Tổng tải & Công suất bơm
              </button>
            </div>
          </div>

          {/* Series picker */}
          {chartType !== 'system' && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-slate-400 mr-1">Chọn đối tượng so sánh:</span>
              {(chartType === 'pressure' ? junctions : pipes).map((item) => {
                const isSelected =
                  chartType === 'pressure'
                    ? activeNodeIds.includes(item.id)
                    : activeLinkIds.includes(item.id);
                return (
                  <button
                    key={item.id}
                    onClick={() => toggleSeriesId(item.id, chartType === 'pressure')}
                    className={`px-2 py-0.5 rounded font-mono text-[11px] border ${
                      isSelected
                        ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-200'
                        : 'bg-[#0B111E] border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    {item.name}
                  </button>
                );
              })}
            </div>
          )}

          {renderMultiChart()}
        </div>

        {/* Full Tabular Data at Selected Hour */}
        <div className="rounded-md border border-slate-800 bg-[#111827] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h3 className="text-sm font-semibold text-slate-100">
                Bảng Số liệu Chi tiết tại giờ {String(currentHour).padStart(2, '0')}:00
              </h3>
              <select
                value={currentHour}
                onChange={(e) => onSelectHour(parseInt(e.target.value))}
                className="bg-[#0B111E] border border-slate-700 rounded px-2.5 py-1 text-xs font-mono text-cyan-300"
              >
                {Array.from({ length: 24 }, (_, h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, '0')}:00
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 bg-[#0B111E] p-1 rounded border border-slate-800">
                <button
                  onClick={() => setTableScope('nodes')}
                  className={`px-3 py-1 rounded text-xs font-medium ${
                    tableScope === 'nodes'
                      ? 'bg-cyan-600/20 text-cyan-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Bảng Nút ({network.nodes.length})
                </button>
                <button
                  onClick={() => setTableScope('links')}
                  className={`px-3 py-1 rounded text-xs font-medium ${
                    tableScope === 'links'
                      ? 'bg-cyan-600/20 text-cyan-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Bảng Đoạn ống ({network.links.length})
                </button>
              </div>

              <button
                onClick={() => {
                  const csv = exportSimulationCsv(network, simulation);
                  downloadTextFile(csv, 'ket-qua-thuy-luc-24h.csv', 'text/csv;charset=utf-8');
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 border border-slate-700"
              >
                <Download className="w-3.5 h-3.5" />
                Xuất CSV 24h
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            {tableScope === 'nodes' ? (
              <table className="w-full text-xs font-mono tabular-nums border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 text-left">
                    <th className="py-2 pr-3">Mã / Tên</th>
                    <th className="py-2 px-2">Loại</th>
                    <th className="py-2 px-2 text-right">Cao độ (m)</th>
                    <th className="py-2 px-2 text-right">Nhu cầu YC (L/s)</th>
                    <th className="py-2 px-2 text-right">Cấp thực tế (L/s)</th>
                    <th className="py-2 px-2 text-right">Rò rỉ (L/s)</th>
                    <th className="py-2 px-2 text-right">Cột áp H (m)</th>
                    <th className="py-2 px-2 text-right">Áp lực dư P (m)</th>
                    <th className="py-2 pl-2">Đánh giá TCVN</th>
                  </tr>
                </thead>
                <tbody>
                  {network.nodes.map((n) => {
                    const nr = step.nodes[n.id];
                    if (!nr) return null;
                    const reqP = n.requiredPressure > 0 ? n.requiredPressure : network.tcvn.minPressure;
                    const statusText =
                      n.type !== 'junction'
                        ? n.type === 'tank'
                          ? `Mực L=${(nr.tankLevel ?? 0).toFixed(2)}m`
                          : 'Nguồn cố định'
                        : nr.pressure < 0
                        ? '✖ Áp lực âm'
                        : nr.pressure < reqP
                        ? `▲ Thiếu áp (<${reqP}m)`
                        : nr.pressure > network.tcvn.maxPressure
                        ? `▲ Áp cao (>${network.tcvn.maxPressure}m)`
                        : '● Đạt chuẩn';
                    const statusColor =
                      n.type !== 'junction'
                        ? 'text-sky-400'
                        : nr.pressure < 0
                        ? 'text-rose-400'
                        : nr.pressure < reqP || nr.pressure > network.tcvn.maxPressure
                        ? 'text-amber-400'
                        : 'text-emerald-400';

                    return (
                      <tr key={n.id} className="border-b border-slate-800/60 hover:bg-slate-800/30 text-slate-200">
                        <td className="py-2 pr-3 font-semibold text-cyan-300">{n.name}</td>
                        <td className="py-2 px-2 text-slate-400">{n.type}</td>
                        <td className="py-2 px-2 text-right">{n.elevation.toFixed(1)}</td>
                        <td className="py-2 px-2 text-right">{nr.demandRequested.toFixed(2)}</td>
                        <td className="py-2 px-2 text-right">{nr.demandActual.toFixed(2)}</td>
                        <td className="py-2 px-2 text-right">{nr.leakageFlow.toFixed(2)}</td>
                        <td className="py-2 px-2 text-right">{nr.head.toFixed(2)}</td>
                        <td className="py-2 px-2 text-right font-semibold">{nr.pressure.toFixed(2)}</td>
                        <td className={`py-2 pl-2 ${statusColor}`}>{statusText}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-xs font-mono tabular-nums border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 text-left">
                    <th className="py-2 pr-3">Mã / Tên</th>
                    <th className="py-2 px-2">Kết nối</th>
                    <th className="py-2 px-2 text-right">Dài L (m)</th>
                    <th className="py-2 px-2 text-right">ĐK D (mm)</th>
                    <th className="py-2 px-2 text-right">Lưu lượng Q (L/s)</th>
                    <th className="py-2 px-2 text-right">Vận tốc V (m/s)</th>
                    <th className="py-2 px-2 text-right">Tổn thất hf (m)</th>
                    <th className="py-2 px-2 text-right">i (m/km)</th>
                    <th className="py-2 pl-2">Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {network.links.map((l) => {
                    const lr = step.links[l.id];
                    if (!lr) return null;
                    return (
                      <tr key={l.id} className="border-b border-slate-800/60 hover:bg-slate-800/30 text-slate-200">
                        <td className="py-2 pr-3 font-semibold text-cyan-300">{l.name}</td>
                        <td className="py-2 px-2 text-slate-400">
                          {l.fromId} → {l.toId}
                        </td>
                        <td className="py-2 px-2 text-right">{l.length}</td>
                        <td className="py-2 px-2 text-right">{l.diameter}</td>
                        <td className="py-2 px-2 text-right">{lr.flow.toFixed(2)}</td>
                        <td className="py-2 px-2 text-right font-semibold">{lr.velocity.toFixed(3)}</td>
                        <td className="py-2 px-2 text-right">{lr.headloss.toFixed(2)}</td>
                        <td className="py-2 px-2 text-right">{lr.unitHeadloss.toFixed(2)}</td>
                        <td className="py-2 pl-2 text-slate-300">
                          {lr.state === 'pump_on'
                            ? `Bơm chạy (${(lr.pumpPowerKw ?? 0).toFixed(1)} kW)`
                            : lr.state === 'pump_off_check'
                            ? 'Bơm tắt / Chặn ngược'
                            : lr.state === 'active_prv'
                            ? 'PRV đang điều áp'
                            : lr.state === 'closed'
                            ? 'Đóng'
                            : 'Mở'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
