import React from 'react';
import { HourlyStepResult, HydraulicLink, HydraulicNode } from '../types/hydraulic';

interface MiniChart24hProps {
  selectedElement: { type: 'node' | 'link'; id: string } | null;
  node?: HydraulicNode;
  link?: HydraulicLink;
  hourly: HourlyStepResult[];
  currentHour: number;
  metric: 'pressure' | 'head' | 'demand' | 'velocity' | 'flow';
  onChangeMetric: (m: 'pressure' | 'head' | 'demand' | 'velocity' | 'flow') => void;
  onSelectHour: (h: number) => void;
}

export const MiniChart24h: React.FC<MiniChart24hProps> = ({
  selectedElement,
  node,
  link,
  hourly,
  currentHour,
  metric,
  onChangeMetric,
  onSelectHour,
}) => {
  if (!selectedElement || hourly.length === 0) {
    return (
      <div className="p-3 text-xs text-slate-400">
        Chọn một nút hoặc đoạn ống trên bản vẽ để xem đồ thị biến thiên 24 giờ.
      </div>
    );
  }

  const values: number[] = hourly.map((step) => {
    if (selectedElement.type === 'node') {
      const nr = step.nodes[selectedElement.id];
      if (!nr) return 0;
      if (metric === 'head') return nr.head;
      if (metric === 'demand') return nr.demandActual;
      return nr.pressure;
    } else {
      const lr = step.links[selectedElement.id];
      if (!lr) return 0;
      if (metric === 'flow') return Math.abs(lr.flow);
      return lr.velocity;
    }
  });

  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const avgVal = values.reduce((a, b) => a + b, 0) / Math.max(values.length, 1);
  const curVal = values[currentHour] ?? 0;

  const span = Math.max(maxVal - minVal, 0.5);
  const yLow = minVal - span * 0.12;
  const yHigh = maxVal + span * 0.12;
  const ySpan = Math.max(yHigh - yLow, 1);

  const w = 276;
  const h = 112;
  const padL = 34;
  const padR = 10;
  const padT = 12;
  const padB = 20;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const points = values.map((v, idx) => {
    const x = padL + (idx / 23) * plotW;
    const y = padT + (1 - (v - yLow) / ySpan) * plotH;
    return { x, y, v, idx };
  });

  const pathD = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaD = `${pathD} L ${points[points.length - 1].x.toFixed(1)} ${padT + plotH} L ${points[0].x.toFixed(1)} ${padT + plotH} Z`;
  const curPt = points[currentHour] ?? points[0];

  const unit =
    selectedElement.type === 'node'
      ? metric === 'demand'
        ? 'L/s'
        : 'm'
      : metric === 'flow'
      ? 'L/s'
      : 'm/s';

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-mono font-semibold text-cyan-400 truncate">
          {node?.name ?? link?.name ?? selectedElement.id}
        </span>
        <select
          value={metric}
          onChange={(e) => onChangeMetric(e.target.value as typeof metric)}
          className="bg-[#0B111E] border border-slate-700 rounded px-2 py-0.5 text-[11px] text-slate-200 focus:outline-none focus:border-cyan-500"
        >
          {selectedElement.type === 'node' ? (
            <>
              <option value="pressure">Áp lực dư P (m)</option>
              <option value="head">Cột áp H (m)</option>
              <option value="demand">Lưu lượng dùng (L/s)</option>
            </>
          ) : (
            <>
              <option value="velocity">Vận tốc V (m/s)</option>
              <option value="flow">Lưu lượng Q (L/s)</option>
            </>
          )}
        </select>
      </div>

      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full h-28 bg-[#0B111E] rounded border border-slate-800 cursor-pointer"
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / rect.width) * w - padL;
          const hour = Math.max(0, Math.min(23, Math.round((relX / plotW) * 23)));
          onSelectHour(hour);
        }}
      >
        <defs>
          <linearGradient id="mini-area-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10B981" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#10B981" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Horizontal grid */}
        {[0, 0.5, 1].map((t) => {
          const gy = padT + t * plotH;
          const gVal = yHigh - t * ySpan;
          return (
            <g key={t}>
              <line x1={padL} y1={gy} x2={w - padR} y2={gy} stroke="#1E293B" strokeWidth={0.8} />
              <text
                x={padL - 4}
                y={gy + 3}
                textAnchor="end"
                className="fill-slate-500 text-[9px] font-mono"
              >
                {gVal.toFixed(1)}
              </text>
            </g>
          );
        })}

        {/* Vertical hour line */}
        <line
          x1={curPt.x}
          y1={padT}
          x2={curPt.x}
          y2={padT + plotH}
          stroke="#06B6D4"
          strokeWidth={1}
          strokeDasharray="3 2"
        />

        <path d={areaD} fill="url(#mini-area-grad)" />
        <path d={pathD} fill="none" stroke="#10B981" strokeWidth={1.8} />

        {/* Current hour dot */}
        <circle cx={curPt.x} cy={curPt.y} r={3.5} fill="#06B6D4" stroke="#090D16" strokeWidth={1.5} />
        <text
          x={Math.min(w - 32, Math.max(padL + 16, curPt.x))}
          y={Math.max(padT + 9, curPt.y - 6)}
          textAnchor="middle"
          className="fill-slate-100 text-[9px] font-mono font-semibold"
        >
          {curVal.toFixed(2)}
        </text>

        {/* X axis ticks */}
        {[0, 6, 12, 18, 23].map((hr) => {
          const tx = padL + (hr / 23) * plotW;
          return (
            <text
              key={hr}
              x={tx}
              y={h - 5}
              textAnchor="middle"
              className="fill-slate-500 text-[9px] font-mono"
            >
              {hr}h
            </text>
          );
        })}
      </svg>

      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
        <span>
          Tại {currentHour}h: <strong className="text-slate-100">{curVal.toFixed(2)}</strong> {unit}
        </span>
        <span>
          Min {minVal.toFixed(1)} · TB {avgVal.toFixed(1)} · Max {maxVal.toFixed(1)}
        </span>
      </div>
    </div>
  );
};
