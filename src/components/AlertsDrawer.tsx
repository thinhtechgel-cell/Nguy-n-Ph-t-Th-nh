import React, { useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, Eye, Info, XCircle } from 'lucide-react';
import { HydraulicAlert, SimulationResult } from '../types/hydraulic';

interface AlertsDrawerProps {
  simulation: SimulationResult | null;
  onInspectAlert: (alert: HydraulicAlert) => void;
  onSelectHour: (hour: number) => void;
}

export const AlertsDrawer: React.FC<AlertsDrawerProps> = ({
  simulation,
  onInspectAlert,
  onSelectHour,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [filter, setFilter] = useState<'all' | 'error' | 'warning' | 'info' | 'matrix'>('all');

  const alerts = simulation?.alerts ?? [];
  const errorCount = alerts.filter((a) => a.severity === 'error').length;
  const warnCount = alerts.filter((a) => a.severity === 'warning').length;
  const infoCount = alerts.filter((a) => a.severity === 'info').length;

  const filteredAlerts =
    filter === 'all' ? alerts : alerts.filter((a) => a.severity === filter);

  return (
    <section className="border-t border-slate-800 bg-[#0E1422] shrink-0">
      {/* Drawer Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 border-b border-slate-800/80">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="flex items-center gap-1.5 text-xs font-semibold text-slate-200 hover:text-cyan-300"
          >
            {collapsed ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            Thông báo Trạng thái, Lỗi & Cảnh báo Mô hình (TCVN 33:2006)
          </button>
          <span className="text-xs font-mono text-amber-400">
            · {alerts.length} cảnh báo thủy lực
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={() => {
              setFilter('all');
              setCollapsed(false);
            }}
            className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
              filter === 'all'
                ? 'bg-cyan-600/20 text-cyan-300 border border-cyan-500/30'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Tất cả
          </button>
          <button
            onClick={() => {
              setFilter('error');
              setCollapsed(false);
            }}
            className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
              filter === 'error'
                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <XCircle className="w-3.5 h-3.5 text-rose-400" />
            Lỗi ({errorCount})
          </button>
          <button
            onClick={() => {
              setFilter('warning');
              setCollapsed(false);
            }}
            className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
              filter === 'warning'
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
            Cảnh báo ({warnCount})
          </button>
          <button
            onClick={() => {
              setFilter('info');
              setCollapsed(false);
            }}
            className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
              filter === 'info'
                ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Info className="w-3.5 h-3.5 text-sky-400" />
            Tiến trình ({infoCount})
          </button>
          <button
            onClick={() => {
              setFilter('matrix');
              setCollapsed(false);
            }}
            className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
              filter === 'matrix'
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Bảng 24h
          </button>
        </div>
      </div>

      {/* Drawer Content */}
      {!collapsed && (
        <div className="h-[138px] overflow-y-auto px-3 py-1.5">
          {filter === 'matrix' && simulation ? (
            <div className="overflow-x-auto">
              <table className="w-full text-[11px] font-mono tabular-nums border-collapse">
                <thead>
                  <tr className="text-slate-400 border-b border-slate-800 text-left">
                    <th className="py-1 pr-3">Giờ</th>
                    <th className="py-1 px-2 text-right">P Min (m)</th>
                    <th className="py-1 px-2 text-right">P TB (m)</th>
                    <th className="py-1 px-2 text-right">P Max (m)</th>
                    <th className="py-1 px-2 text-right">Lưu lượng cấp (L/s)</th>
                    <th className="py-1 px-2 text-right">Rò rỉ (L/s)</th>
                    <th className="py-1 px-2 text-right">Công suất bơm (kW)</th>
                  </tr>
                </thead>
                <tbody>
                  {simulation.hourly.map((s) => (
                    <tr
                      key={s.hour}
                      onClick={() => onSelectHour(s.hour)}
                      className="border-b border-slate-800/50 hover:bg-slate-800/40 cursor-pointer text-slate-300"
                    >
                      <td className="py-1 pr-3 font-semibold text-cyan-400">{s.hour}:00</td>
                      <td className="py-1 px-2 text-right">{s.summary.minPressure.toFixed(2)}</td>
                      <td className="py-1 px-2 text-right">{s.summary.avgPressure.toFixed(2)}</td>
                      <td className="py-1 px-2 text-right">{s.summary.maxPressure.toFixed(2)}</td>
                      <td className="py-1 px-2 text-right">{s.summary.totalDemandActual.toFixed(1)}</td>
                      <td className="py-1 px-2 text-right">{s.summary.totalLeakage.toFixed(2)}</td>
                      <td className="py-1 px-2 text-right">{s.summary.totalPumpPowerKw.toFixed(1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : filteredAlerts.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-400">
              {simulation
                ? 'Không có cảnh báo vi phạm nào trong mục đang lọc — Mạng lưới vận hành ổn định theo ngưỡng TCVN 33:2006.'
                : 'Nhấn "Chạy Thủy Lực (F9)" để phân tích trạng thái và cảnh báo toàn mạng lưới 24 giờ.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-800/60">
              {filteredAlerts.map((alert) => (
                <div
                  key={alert.id}
                  className="flex items-center justify-between gap-3 py-1.5 text-xs hover:bg-slate-800/30 px-1 rounded"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`font-mono font-semibold w-20 shrink-0 ${
                        alert.severity === 'error'
                          ? 'text-rose-400'
                          : alert.severity === 'warning'
                          ? 'text-amber-400'
                          : 'text-sky-400'
                      }`}
                    >
                      {alert.severity === 'error'
                        ? '✖ LỖI'
                        : alert.severity === 'warning'
                        ? '▲ CẢNH BÁO'
                        : '● THÔNG TIN'}
                    </span>
                    <span className="font-mono text-slate-400 w-24 shrink-0 truncate">
                      {alert.badgeText}
                    </span>
                    <span className="font-mono font-semibold text-slate-100 w-20 shrink-0 truncate">
                      {alert.elementName}
                    </span>
                    <span className="text-slate-300 truncate">
                      <strong className="text-slate-100">{alert.title}:</strong> {alert.detail}
                    </span>
                  </div>
                  <button
                    onClick={() => onInspectAlert(alert)}
                    className="flex items-center gap-1 px-2.5 py-0.5 rounded bg-slate-800 hover:bg-cyan-600/30 text-cyan-300 border border-slate-700 text-[11px] shrink-0 whitespace-nowrap"
                  >
                    <Eye className="w-3 h-3" />
                    Xem
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
