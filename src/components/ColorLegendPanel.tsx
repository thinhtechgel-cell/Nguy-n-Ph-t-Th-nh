import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import {
  HydraulicNetwork,
  LinkDisplayMetric,
  NodeDisplayMetric,
  SimulationResult,
} from '../types/hydraulic';
import { getLinkLegendBands, getNodeLegendBands } from '../utils/hydraulicColors';

interface ColorLegendPanelProps {
  network: HydraulicNetwork;
  simulation: SimulationResult | null;
  currentHour: number;
  showNodes: boolean;
  onToggleShowNodes: (v: boolean) => void;
  showLinks: boolean;
  onToggleShowLinks: (v: boolean) => void;
  showContours: boolean;
  onToggleShowContours: (v: boolean) => void;
  nodeMetric: NodeDisplayMetric;
  onChangeNodeMetric: (m: NodeDisplayMetric) => void;
  linkMetric: LinkDisplayMetric;
  onChangeLinkMetric: (m: LinkDisplayMetric) => void;
  onJumpToElement: (type: 'node' | 'link', id: string) => void;
}

export const ColorLegendPanel: React.FC<ColorLegendPanelProps> = ({
  network,
  simulation,
  currentHour,
  showNodes,
  onToggleShowNodes,
  showLinks,
  onToggleShowLinks,
  showContours,
  onToggleShowContours,
  nodeMetric,
  onChangeNodeMetric,
  linkMetric,
  onChangeLinkMetric,
  onJumpToElement,
}) => {
  const [collapsed, setCollapsed] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [searchType, setSearchType] = useState<'all' | 'node' | 'link'>('all');
  const [query, setQuery] = useState('');

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const items: Array<{ type: 'node' | 'link'; id: string; name: string; sub: string }> = [];
    if (searchType === 'all' || searchType === 'node') {
      network.nodes.forEach((n) => {
        if (n.name.toLowerCase().includes(q) || n.id.toLowerCase().includes(q)) {
          const p = simulation?.hourly[currentHour]?.nodes[n.id]?.pressure;
          items.push({
            type: 'node',
            id: n.id,
            name: n.name,
            sub: p !== undefined ? `P=${p.toFixed(1)} m` : `Z=${n.elevation} m`,
          });
        }
      });
    }
    if (searchType === 'all' || searchType === 'link') {
      network.links.forEach((l) => {
        if (l.name.toLowerCase().includes(q) || l.id.toLowerCase().includes(q)) {
          const v = simulation?.hourly[currentHour]?.links[l.id]?.velocity;
          items.push({
            type: 'link',
            id: l.id,
            name: l.name,
            sub: v !== undefined ? `V=${v.toFixed(2)} m/s` : `D${l.diameter}`,
          });
        }
      });
    }
    return items.slice(0, 8);
  }, [query, searchType, network.nodes, network.links, simulation, currentHour]);

  if (collapsed) {
    return (
      <button
        onClick={() => setCollapsed(false)}
        title="Mở bảng Thông số màu & Tìm kiếm"
        className="absolute top-3 left-3 z-10 flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#111827]/95 px-2.5 py-1.5 text-xs text-slate-200 hover:border-cyan-500"
      >
        <ChevronRight className="w-4 h-4 text-cyan-400" />
        Thông số màu
      </button>
    );
  }

  const nodeBands = getNodeLegendBands(nodeMetric, network.tcvn);
  const linkBands = getLinkLegendBands(linkMetric, network.tcvn);

  return (
    <div className="absolute top-3 left-3 z-10 w-[252px] flex flex-col gap-2">
      {/* Quick Search Box */}
      <div className="rounded-md border border-slate-800 bg-[#111827]/95 p-2">
        <div className="flex items-center gap-1.5">
          <select
            value={searchType}
            onChange={(e) => setSearchType(e.target.value as typeof searchType)}
            className="bg-[#0B111E] border border-slate-700 rounded px-1.5 py-1 text-[11px] text-slate-200 focus:outline-none focus:border-cyan-500"
          >
            <option value="all">Tất cả</option>
            <option value="node">Nút</option>
            <option value="link">Ống</option>
          </select>
          <div className="relative flex-1">
            <input
              type="text"
              placeholder="Tìm nút, ống, bơm..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full bg-[#0B111E] border border-slate-700 rounded pl-2 pr-6 py-1 text-[11px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
            />
            <Search className="w-3.5 h-3.5 text-slate-400 absolute right-1.5 top-1.5 pointer-events-none" />
          </div>
        </div>
        {searchResults.length > 0 && (
          <div className="mt-1.5 border-t border-slate-800 pt-1 space-y-0.5 max-h-36 overflow-y-auto">
            {searchResults.map((item) => (
              <button
                key={`${item.type}-${item.id}`}
                onClick={() => {
                  onJumpToElement(item.type, item.id);
                  setQuery('');
                }}
                className="w-full flex items-center justify-between px-2 py-1 rounded text-[11px] hover:bg-slate-800 text-left"
              >
                <span className="font-mono text-cyan-300 font-medium">{item.name}</span>
                <span className="font-mono text-slate-400 tabular-nums">{item.sub}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Color Legend Card */}
      <div className="rounded-md border border-slate-800 bg-[#111827]/95 p-3 space-y-3">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2">
          <span className="text-xs font-semibold text-slate-100">Hiển thị Thông số Màu</span>
          <button
            onClick={() => setCollapsed(true)}
            title="Thu gọn"
            className="text-slate-400 hover:text-slate-200"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>

        {/* Node Metric Section */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-rose-400">Nút</span>
            <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={showNodes}
                onChange={(e) => onToggleShowNodes(e.target.checked)}
                className="accent-cyan-500 rounded"
              />
              Bật xem
            </label>
          </div>

          <select
            value={nodeMetric}
            onChange={(e) => onChangeNodeMetric(e.target.value as NodeDisplayMetric)}
            className="w-full bg-[#0B111E] border border-slate-700 rounded px-2 py-1 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
          >
            <option value="pressure">Áp lực dư P (m)</option>
            <option value="head">Cột áp thủy lực H (m)</option>
            <option value="demand">Lưu lượng dùng (L/s)</option>
          </select>

          <div className="space-y-1 pt-0.5">
            {nodeBands.map((band) => (
              <div key={band.label} className="flex items-center gap-2 text-[11px] font-mono text-slate-300">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: band.color }}
                />
                <span>{band.label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Link Metric Section */}
        <div className="space-y-1.5 border-t border-slate-800 pt-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-amber-400">Đoạn ống</span>
            <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={showLinks}
                onChange={(e) => onToggleShowLinks(e.target.checked)}
                className="accent-cyan-500 rounded"
              />
              Bật xem
            </label>
          </div>

          <select
            value={linkMetric}
            onChange={(e) => onChangeLinkMetric(e.target.value as LinkDisplayMetric)}
            className="w-full bg-[#0B111E] border border-slate-700 rounded px-2 py-1 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
          >
            <option value="velocity">Vận tốc V (m/s)</option>
            <option value="flow">Lưu lượng Q (L/s)</option>
            <option value="headloss">Tổn thất đơn vị i (m/km)</option>
          </select>

          <div className="space-y-1 pt-0.5">
            {linkBands.map((band) => (
              <div key={band.label} className="flex items-center gap-2 text-[11px] font-mono text-slate-300">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: band.color }}
                />
                <span>{band.label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Contour Toggle */}
        <div className="border-t border-slate-800 pt-2 flex items-center justify-between gap-2">
          <button
            onClick={() => onToggleShowContours(!showContours)}
            className={`w-full py-1.5 px-2.5 rounded text-xs font-medium border transition-colors ${
              showContours
                ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-300'
                : 'bg-[#0B111E] border-slate-700 text-slate-300 hover:border-slate-600'
            }`}
          >
            {showContours ? 'Đang bật Đồng mức áp lực' : 'Bật Vùng đồng mức áp lực'}
          </button>
        </div>
      </div>
    </div>
  );
};
