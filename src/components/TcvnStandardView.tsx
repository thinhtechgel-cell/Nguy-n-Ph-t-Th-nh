import React, { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { TcvnThresholds } from '../types/hydraulic';

interface TcvnStandardViewProps {
  currentTcvn: TcvnThresholds;
  onApplyTcvn: (next: TcvnThresholds) => void;
}

const PRESETS: TcvnThresholds[] = [
  {
    presetName: 'TCVN 33:2006 — Khu dân cư 1–2 tầng',
    minPressure: 10,
    maxPressure: 45,
    minVelocity: 0.35,
    maxVelocity: 2.2,
    economicVelocityMin: 0.6,
    economicVelocityMax: 1.5,
    pdaMinPressure: 0,
  },
  {
    presetName: 'TCVN 33:2006 — Đô thị 3–4 tầng',
    minPressure: 14,
    maxPressure: 45,
    minVelocity: 0.35,
    maxVelocity: 2.2,
    economicVelocityMin: 0.6,
    economicVelocityMax: 1.5,
    pdaMinPressure: 0,
  },
  {
    presetName: 'TCVN 33:2006 — Đô thị hỗn hợp 5–6 tầng',
    minPressure: 18,
    maxPressure: 55,
    minVelocity: 0.4,
    maxVelocity: 2.4,
    economicVelocityMin: 0.6,
    economicVelocityMax: 1.5,
    pdaMinPressure: 0,
  },
];

export const TcvnStandardView: React.FC<TcvnStandardViewProps> = ({
  currentTcvn,
  onApplyTcvn,
}) => {
  const [draft, setDraft] = useState<TcvnThresholds>(currentTcvn);
  const [savedNotice, setSavedNotice] = useState(false);

  const handleApply = () => {
    onApplyTcvn(draft);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 3000);
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#090D16] p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="border-b border-slate-800 pb-4">
          <h1 className="text-2xl font-bold text-slate-100">
            Tiêu chuẩn Kỹ thuật Cấp nước Đô thị — TCVN 33:2006
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Tra cứu các ngưỡng áp lực tự do, vận tốc dòng chảy kinh tế và tùy chỉnh bộ kiểm tra cảnh báo áp dụng trực tiếp cho mô phỏng & tối ưu PSO.
          </p>
        </div>

        {/* Interactive Threshold Editor */}
        <div className="rounded-md border border-slate-800 bg-[#111827] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-cyan-400">
              Bộ ngưỡng kiểm tra áp dụng cho Mô hình hiện tại
            </h2>
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map((p) => (
                <button
                  key={p.presetName}
                  onClick={() => setDraft(p)}
                  className={`px-2.5 py-1 rounded text-xs border transition-colors ${
                    draft.presetName === p.presetName
                      ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-200'
                      : 'bg-[#0B111E] border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  {p.presetName.replace('TCVN 33:2006 — ', '')}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Áp lực tự do tối thiểu P_min (m)
              </label>
              <input
                type="number"
                step="1"
                value={draft.minPressure}
                onChange={(e) =>
                  setDraft({ ...draft, presetName: 'Tùy chỉnh', minPressure: parseFloat(e.target.value) || 10 })
                }
                className="w-full bg-[#0B111E] border border-slate-700 rounded px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Áp lực tối đa cho phép P_max (m)
              </label>
              <input
                type="number"
                step="1"
                value={draft.maxPressure}
                onChange={(e) =>
                  setDraft({ ...draft, presetName: 'Tùy chỉnh', maxPressure: parseFloat(e.target.value) || 45 })
                }
                className="w-full bg-[#0B111E] border border-slate-700 rounded px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Vận tốc tối thiểu tự rửa V_min (m/s)
              </label>
              <input
                type="number"
                step="0.05"
                value={draft.minVelocity}
                onChange={(e) =>
                  setDraft({ ...draft, presetName: 'Tùy chỉnh', minVelocity: parseFloat(e.target.value) || 0.35 })
                }
                className="w-full bg-[#0B111E] border border-slate-700 rounded px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Vận tốc tối đa V_max (m/s)
              </label>
              <input
                type="number"
                step="0.1"
                value={draft.maxVelocity}
                onChange={(e) =>
                  setDraft({ ...draft, presetName: 'Tùy chỉnh', maxVelocity: parseFloat(e.target.value) || 2.2 })
                }
                className="w-full bg-[#0B111E] border border-slate-700 rounded px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100"
              />
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={handleApply}
              className="flex items-center gap-1.5 px-4 py-2 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold transition-colors"
            >
              <CheckCircle2 className="w-4 h-4" />
              Áp dụng bộ ngưỡng & Chạy lại thủy lực
            </button>
            {savedNotice && (
              <span className="text-xs text-emerald-400">
                Đã cập nhật ngưỡng TCVN và tính lại toàn mạng lưới 24h!
              </span>
            )}
          </div>
        </div>

        {/* TCVN Reference Tables */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="rounded-md border border-slate-800 bg-[#111827] p-4 space-y-3">
            <h3 className="text-sm font-semibold text-slate-100">
              Bảng 1: Áp lực tự do tối thiểu trong mạng lưới (Điều 6.13 — TCVN 33:2006)
            </h3>
            <table className="w-full text-xs font-mono tabular-nums border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 text-left">
                  <th className="py-2">Quy mô công trình</th>
                  <th className="py-2 text-right">Áp lực tối thiểu H_td</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-300">
                <tr>
                  <td className="py-2 font-sans">Nhà 1 tầng (giờ dùng nước lớn nhất)</td>
                  <td className="py-2 text-right text-cyan-300">≥ 10.0 m</td>
                </tr>
                <tr>
                  <td className="py-2 font-sans">Mỗi tầng tăng thêm (+1 tầng)</td>
                  <td className="py-2 text-right text-cyan-300">+ 4.0 m / tầng</td>
                </tr>
                <tr>
                  <td className="py-2 font-sans">Đô thị phổ biến 3–4 tầng</td>
                  <td className="py-2 text-right text-emerald-400">18.0 – 22.0 m</td>
                </tr>
                <tr>
                  <td className="py-2 font-sans">Áp lực tự do tối đa giờ dùng nước ít nhất</td>
                  <td className="py-2 text-right text-amber-400">≤ 45.0 – 60.0 m</td>
                </tr>
                <tr>
                  <td className="py-2 font-sans">Mạng cấp nước chữa cháy áp lực thấp</td>
                  <td className="py-2 text-right text-cyan-300">≥ 10.0 m</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="rounded-md border border-slate-800 bg-[#111827] p-4 space-y-3">
            <h3 className="text-sm font-semibold text-slate-100">
              Bảng 2: Vận tốc kinh tế & Giới hạn trong đường ống cấp nước
            </h3>
            <table className="w-full text-xs font-mono tabular-nums border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 text-left">
                  <th className="py-2">Dải đường kính ống</th>
                  <th className="py-2 text-right">Vận tốc kinh tế (m/s)</th>
                  <th className="py-2 text-right">V_max (m/s)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-300">
                <tr>
                  <td className="py-2">DN 80 – DN 150 mm</td>
                  <td className="py-2 text-right text-emerald-400">0.50 – 1.10</td>
                  <td className="py-2 text-right text-amber-400">2.00</td>
                </tr>
                <tr>
                  <td className="py-2">DN 200 – DN 300 mm</td>
                  <td className="py-2 text-right text-emerald-400">0.70 – 1.40</td>
                  <td className="py-2 text-right text-amber-400">2.20</td>
                </tr>
                <tr>
                  <td className="py-2">DN 350 – DN 500 mm</td>
                  <td className="py-2 text-right text-emerald-400">0.90 – 1.60</td>
                  <td className="py-2 text-right text-amber-400">2.50</td>
                </tr>
                <tr>
                  <td className="py-2">Trên DN 600 mm (Ống truyền tải)</td>
                  <td className="py-2 text-right text-emerald-400">1.10 – 1.80</td>
                  <td className="py-2 text-right text-amber-400">3.00</td>
                </tr>
                <tr>
                  <td className="py-2 font-sans">Vận tốc tối thiểu tránh lắng cặn</td>
                  <td className="py-2 text-right text-sky-400" colSpan={2}>
                    ≥ 0.30 – 0.50 m/s
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
