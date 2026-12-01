import React, { useState } from 'react';
import { Lock, Unlock, Sliders, ListTree, X } from 'lucide-react';
import {
  HourlyStepResult,
  HydraulicLink,
  HydraulicNetwork,
  HydraulicNode,
  SimulationResult,
} from '../types/hydraulic';
import { MiniChart24h } from './MiniChart24h';

interface PropertiesPanelProps {
  network: HydraulicNetwork;
  simulation: SimulationResult | null;
  currentHour: number;
  selectedElement: { type: 'node' | 'link'; id: string } | null;
  onSelectElement: (sel: { type: 'node' | 'link'; id: string }) => void;
  onUpdateNode: (nodeId: string, patch: Partial<HydraulicNode>) => void;
  onUpdateLink: (linkId: string, patch: Partial<HydraulicLink>) => void;
  onRenameNode: (oldId: string, newName: string) => void;
  onRenameLink: (oldId: string, newName: string) => void;
  onSelectHour: (h: number) => void;
  onCloseMobile?: () => void;
}

export const PropertiesPanel: React.FC<PropertiesPanelProps> = ({
  network,
  simulation,
  currentHour,
  selectedElement,
  onSelectElement,
  onUpdateNode,
  onUpdateLink,
  onRenameNode,
  onRenameLink,
  onSelectHour,
  onCloseMobile,
}) => {
  const [panelTab, setPanelTab] = useState<'props' | 'directory'>('props');
  const [miniMetric, setMiniMetric] = useState<
    'pressure' | 'head' | 'demand' | 'velocity' | 'flow'
  >('pressure');
  const [nameDraft, setNameDraft] = useState<string | null>(null);

  const selectedNode =
    selectedElement?.type === 'node'
      ? network.nodes.find((n) => n.id === selectedElement.id)
      : undefined;
  const selectedLink =
    selectedElement?.type === 'link'
      ? network.links.find((l) => l.id === selectedElement.id)
      : undefined;

  const stepResult: HourlyStepResult | undefined = simulation?.hourly[currentHour];

  // Keep miniMetric valid for node vs link
  const effectiveMiniMetric =
    selectedElement?.type === 'node'
      ? miniMetric === 'velocity' || miniMetric === 'flow'
        ? 'pressure'
        : miniMetric
      : miniMetric === 'pressure' || miniMetric === 'head' || miniMetric === 'demand'
      ? 'velocity'
      : miniMetric;

  const handleApplyName = () => {
    if (!nameDraft || !nameDraft.trim()) {
      setNameDraft(null);
      return;
    }
    if (selectedNode) {
      onRenameNode(selectedNode.id, nameDraft.trim());
    } else if (selectedLink) {
      onRenameLink(selectedLink.id, nameDraft.trim());
    }
    setNameDraft(null);
  };

  return (
    <aside className="w-full md:w-[320px] shrink-0 md:border-l border-slate-800 bg-[#111827] flex flex-col h-full overflow-hidden">
      {/* Top tab switch */}
      <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2">
        <div className="flex items-center gap-1 bg-[#0B111E] p-0.5 rounded border border-slate-800">
          <button
            onClick={() => setPanelTab('props')}
            className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              panelTab === 'props'
                ? 'bg-cyan-600/20 text-cyan-300 border border-cyan-500/30'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            Thuộc tính
          </button>
          <button
            onClick={() => setPanelTab('directory')}
            className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              panelTab === 'directory'
                ? 'bg-cyan-600/20 text-cyan-300 border border-cyan-500/30'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <ListTree className="w-3.5 h-3.5" />
            Nút & Ống
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-mono text-cyan-400 truncate max-w-[105px]">
            {selectedNode
              ? `${selectedNode.type === 'reservoir' ? 'Bể' : selectedNode.type === 'tank' ? 'Đài' : 'Nút'} ${selectedNode.name}`
              : selectedLink
              ? selectedLink.name
              : 'Chưa chọn'}
          </span>
          {onCloseMobile && (
            <button
              onClick={onCloseMobile}
              aria-label="Đóng bảng thuộc tính"
              className="md:hidden p-1.5 rounded bg-slate-800 text-slate-300 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {panelTab === 'directory' ? (
        <div className="flex-1 overflow-y-auto p-3 space-y-4">
          <div>
            <div className="text-xs font-semibold text-slate-300 mb-2 flex justify-between">
              <span>Danh sách Nút ({network.nodes.length})</span>
              <span className="text-slate-500 font-mono">P ({currentHour}h)</span>
            </div>
            <div className="space-y-1">
              {network.nodes.map((n) => {
                const nr = stepResult?.nodes[n.id];
                const isSel = selectedElement?.type === 'node' && selectedElement.id === n.id;
                return (
                  <button
                    key={n.id}
                    onClick={() => {
                      onSelectElement({ type: 'node', id: n.id });
                      setPanelTab('props');
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded text-xs transition-colors border ${
                      isSel
                        ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-200'
                        : 'bg-[#0B111E] border-slate-800/80 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <span className="font-mono font-medium">
                      {n.name}{' '}
                      <span className="text-[10px] text-slate-500">
                        ({n.type === 'reservoir' ? 'Nguồn' : n.type === 'tank' ? 'Đài' : 'Nút'})
                      </span>
                    </span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {nr
                        ? n.type === 'tank'
                          ? `L=${(nr.tankLevel ?? 0).toFixed(1)}m`
                          : `${nr.pressure.toFixed(1)} m`
                        : `Z=${n.elevation}m`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="text-xs font-semibold text-slate-300 mb-2 flex justify-between">
              <span>Danh sách Đoạn ({network.links.length})</span>
              <span className="text-slate-500 font-mono">V / Q ({currentHour}h)</span>
            </div>
            <div className="space-y-1">
              {network.links.map((l) => {
                const lr = stepResult?.links[l.id];
                const isSel = selectedElement?.type === 'link' && selectedElement.id === l.id;
                return (
                  <button
                    key={l.id}
                    onClick={() => {
                      onSelectElement({ type: 'link', id: l.id });
                      setPanelTab('props');
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded text-xs transition-colors border ${
                      isSel
                        ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-200'
                        : 'bg-[#0B111E] border-slate-800/80 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <span className="font-mono font-medium truncate">
                      {l.name}{' '}
                      <span className="text-[10px] text-slate-500">
                        ({l.fromId}→{l.toId})
                      </span>
                    </span>
                    <span className="font-mono tabular-nums text-slate-400 shrink-0 ml-2">
                      {lr ? `${lr.velocity.toFixed(2)} m/s` : `D${l.diameter}`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3">
          {!selectedNode && !selectedLink && (
            <div className="rounded border border-slate-800 bg-[#0B111E] p-4 text-xs text-slate-400 leading-relaxed">
              Nhấp vào một <strong className="text-slate-200">Nút</strong>,{' '}
              <strong className="text-slate-200">Đài nước</strong>,{' '}
              <strong className="text-slate-200">Đoạn ống</strong>,{' '}
              <strong className="text-slate-200">Trạm bơm</strong> hoặc{' '}
              <strong className="text-slate-200">Van PRV</strong> trên bản vẽ để xem và hiệu chỉnh thông số kỹ thuật.
            </div>
          )}

          {/* Node Properties Form */}
          {selectedNode && (
            <div className="space-y-2.5">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Tên / Mã đối tượng (Enter để đổi)
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={nameDraft ?? selectedNode.name}
                    onChange={(e) => setNameDraft(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleApplyName()}
                    className="flex-1 bg-[#0B111E] border border-slate-700 rounded px-2.5 py-1.5 text-xs font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                  <button
                    onClick={handleApplyName}
                    className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 border border-slate-700 whitespace-nowrap"
                  >
                    Đổi tên
                  </button>
                </div>
              </div>

              <button
                onClick={() => onUpdateNode(selectedNode.id, { locked: !selectedNode.locked })}
                className={`w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded text-xs border transition-colors ${
                  selectedNode.locked
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                    : 'bg-[#0B111E] border-slate-700 text-slate-300 hover:border-slate-600'
                }`}
              >
                {selectedNode.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                {selectedNode.locked ? 'Đã khóa vị trí (Bấm để mở)' : 'Chưa khóa vị trí (Bấm để khóa)'}
              </button>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Cao độ MĐTN (m)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={selectedNode.elevation}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, { elevation: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full bg-[#0B111E] border border-slate-700 rounded px-2 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">MĐTK (m)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={selectedNode.designElevation ?? selectedNode.elevation}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, {
                        designElevation: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="w-full bg-[#0B111E] border border-slate-700 rounded px-2 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              {selectedNode.type === 'junction' && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Nhu cầu (L/s)</label>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        value={selectedNode.baseDemand}
                        onChange={(e) =>
                          onUpdateNode(selectedNode.id, {
                            baseDemand: Math.max(0, parseFloat(e.target.value) || 0),
                          })
                        }
                        className="w-full bg-[#0B111E] border border-slate-700 rounded px-2 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Pattern 24h</label>
                      <select
                        value={selectedNode.patternId}
                        onChange={(e) =>
                          onUpdateNode(selectedNode.id, { patternId: e.target.value })
                        }
                        className="w-full bg-[#0B111E] border border-slate-700 rounded px-2 py-1.5 text-xs font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
                      >
                        {network.patterns.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.id}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Emitter rò rỉ (C)</label>
                      <input
                        type="number"
                        step="0.02"
                        min="0"
                        value={selectedNode.emitterCoeff}
                        onChange={(e) =>
                          onUpdateNode(selectedNode.id, {
                            emitterCoeff: Math.max(0, parseFloat(e.target.value) || 0),
                          })
                        }
                        className="w-full bg-[#0B111E] border border-slate-700 rounded px-2 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">P yêu cầu (m)</label>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        value={selectedNode.requiredPressure}
                        onChange={(e) =>
                          onUpdateNode(selectedNode.id, {
                            requiredPressure: Math.max(0, parseFloat(e.target.value) || 0),
                          })
                        }
                        className="w-full bg-[#0B111E] border border-slate-700 rounded px-2 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                  </div>
                </>
              )}

              {selectedNode.type === 'reservoir' && (
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Cột áp nguồn H (m)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={selectedNode.reservoirHead ?? selectedNode.elevation}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, {
                        reservoirHead: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="w-full bg-[#0B111E] border border-slate-700 rounded px-2 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                </div>
              )}

              {selectedNode.type === 'tank' && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Mực ban đầu (m)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={selectedNode.tankInitLevel ?? 5}
                      onChange={(e) =>
                        onUpdateNode(selectedNode.id, {
                          tankInitLevel: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="w-full bg-[#0B111E] border border-slate-700 rounded px-2 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Đường kính đài (m)</label>
                    <input
                      type="number"
                      step="1"
                      min="1"
                      value={selectedNode.tankDiameter ?? 12}
                      onChange={(e) =>
                        onUpdateNode(selectedNode.id, {
                          tankDiameter: Math.max(1, parseFloat(e.target.value) || 1),
                        })
                      }
                      className="w-full bg-[#0B111E] border border-slate-700 rounded px-2 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Mực tối thiểu (m)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={selectedNode.tankMinLevel ?? 1}
                      onChange={(e) =>
                        onUpdateNode(selectedNode.id, {
                          tankMinLevel: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="w-full bg-[#0B111E] border border-slate-700 rounded px-2 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Mực tối đa (m)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={selectedNode.tankMaxLevel ?? 10}
                      onChange={(e) =>
                        onUpdateNode(selectedNode.id, {
                          tankMaxLevel: parseFloat(e.target.value) || 10,
                        })
                      }
                      className="w-full bg-[#0B111E] border border-slate-700 rounded px-2 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Link Properties Form */}
          {selectedLink && (
            <div className="space-y-2.5">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Tên / Mã đoạn (Enter để đổi)
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={nameDraft ?? selectedLink.name}
                    onChange={(e) => setNameDraft(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleApplyName()}
                    className="flex-1 bg-[#0B111E] border border-slate-700 rounded px-2.5 py-1.5 text-xs font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                  <button
                    onClick={handleApplyName}
                    className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 border border-slate-700"
                  >
                    Đổi tên
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs text-slate-400 bg-[#0B111E] px-2.5 py-1.5 rounded border border-slate-800">
                <span>
                  Kết nối: <strong className="font-mono text-slate-200">{selectedLink.fromId} → {selectedLink.toId}</strong>
                </span>
                <select
                  value={selectedLink.status}
                  onChange={(e) =>
                    onUpdateLink(selectedLink.id, {
                      status: e.target.value as 'open' | 'closed',
                    })
                  }
                  className="bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-[11px] text-slate-200"
                >
                  <option value="open">Đang mở</option>
                  <option value="closed">Đóng van</option>
                </select>
              </div>

              {selectedLink.type === 'pipe' && (
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Dài L (m)</label>
                    <input
                      type="number"
                      step="10"
                      min="1"
                      value={selectedLink.length}
                      onChange={(e) =>
                        onUpdateLink(selectedLink.id, {
                          length: Math.max(1, parseFloat(e.target.value) || 1),
                        })
                      }
                      className="w-full bg-[#0B111E] border border-slate-700 rounded px-2 py-1.5 text-xs font-mono tabular-nums text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">ĐK D (mm)</label>
                    <input
                      type="number"
                      step="25"
                      min="20"
                      value={selectedLink.diameter}
                      onChange={(e) =>
                        onUpdateLink(selectedLink.id, {
                          diameter: Math.max(20, parseFloat(e.target.value) || 100),
                        })
                      }
                      className="w-full bg-[#0B111E] border border-slate-700 rounded px-2 py-1.5 text-xs font-mono tabular-nums text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Nhám C</label>
                    <input
                      type="number"
                      step="5"
                      min="40"
                      max="160"
                      value={selectedLink.roughness}
                      onChange={(e) =>
                        onUpdateLink(selectedLink.id, {
                          roughness: Math.max(40, parseFloat(e.target.value) || 120),
                        })
                      }
                      className="w-full bg-[#0B111E] border border-slate-700 rounded px-2 py-1.5 text-xs font-mono tabular-nums text-slate-100"
                    />
                  </div>
                </div>
              )}

              {selectedLink.type === 'pump' && (
                <div className="space-y-2">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Đường đặc tính bơm</label>
                    <select
                      value={selectedLink.pumpCurveId ?? ''}
                      onChange={(e) =>
                        onUpdateLink(selectedLink.id, { pumpCurveId: e.target.value })
                      }
                      className="w-full bg-[#0B111E] border border-slate-700 rounded px-2 py-1.5 text-xs font-mono text-slate-100"
                    >
                      {network.curves.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Tốc độ cơ sở (ω)</label>
                      <input
                        type="number"
                        step="0.05"
                        min="0"
                        max="1.3"
                        value={selectedLink.pumpSpeed ?? 1.0}
                        onChange={(e) => {
                          const v = Math.max(0, Math.min(1.3, parseFloat(e.target.value) || 0));
                          onUpdateLink(selectedLink.id, {
                            pumpSpeed: v,
                            pumpSchedule24h: Array(24).fill(v),
                          });
                        }}
                        className="w-full bg-[#0B111E] border border-slate-700 rounded px-2 py-1.5 text-xs font-mono tabular-nums text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Tại giờ {currentHour}h</label>
                      <div className="bg-[#0B111E] border border-slate-800 rounded px-2 py-1.5 text-xs font-mono tabular-nums text-amber-300">
                        ω = {(selectedLink.pumpSchedule24h?.[currentHour] ?? selectedLink.pumpSpeed ?? 1).toFixed(2)}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {selectedLink.type === 'prv' && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Áp lực đặt PRV (m)</label>
                    <input
                      type="number"
                      step="0.5"
                      min="5"
                      max="60"
                      value={selectedLink.prvSetting ?? 22}
                      onChange={(e) => {
                        const v = Math.max(5, parseFloat(e.target.value) || 22);
                        onUpdateLink(selectedLink.id, {
                          prvSetting: v,
                          prvSchedule24h: Array(24).fill(v),
                        });
                      }}
                      className="w-full bg-[#0B111E] border border-slate-700 rounded px-2 py-1.5 text-xs font-mono tabular-nums text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Đặt tại {currentHour}h</label>
                    <div className="bg-[#0B111E] border border-slate-800 rounded px-2 py-1.5 text-xs font-mono tabular-nums text-purple-300">
                      {(selectedLink.prvSchedule24h?.[currentHour] ?? selectedLink.prvSetting ?? 22).toFixed(1)} m
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Divider + Mini 24h Chart */}
          <div className="border-t border-slate-800 pt-3 mt-1">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-200">Đồ thị Mini 24h</span>
              <span className="text-[11px] text-slate-400">Nhấp biểu đồ để tua giờ</span>
            </div>
            <MiniChart24h
              selectedElement={selectedElement}
              node={selectedNode}
              link={selectedLink}
              hourly={simulation?.hourly ?? []}
              currentHour={currentHour}
              metric={effectiveMiniMetric}
              onChangeMetric={setMiniMetric}
              onSelectHour={onSelectHour}
            />
          </div>
        </div>
      )}
    </aside>
  );
};
