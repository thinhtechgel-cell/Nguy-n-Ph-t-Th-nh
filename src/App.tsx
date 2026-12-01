import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  ChevronDown,
  Download,
  Eye,
  FastForward,
  GitBranch,
  Hand,
  Lock,
  Maximize2,
  MousePointer2,
  Network,
  Pause,
  Play,
  PlusCircle,
  Redo2,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Sliders,
  Trash2,
  Undo2,
  Unlock,
  Upload,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AlertsDrawer } from './components/AlertsDrawer';
import { AnalyticsView } from './components/AnalyticsView';
import { ColorLegendPanel } from './components/ColorLegendPanel';
import { NetworkCanvas } from './components/NetworkCanvas';
import { PropertiesPanel } from './components/PropertiesPanel';
import { PsoOptimizationView } from './components/PsoOptimizationView';
import { OfflineIndicator, PwaInstallControl } from './components/PwaInstallControl';
import { TcvnStandardView } from './components/TcvnStandardView';
import { TheoryView } from './components/TheoryView';
import { SAMPLE_NETWORKS, SAMPLE_NETWORK_URBAN_DMA } from './data/sampleNetworks';
import {
  downloadTextFile,
  exportToEpanetInp,
  parseEpanetInp,
} from './engine/epanetIo';
import { runEpsSimulation, validateNetworkTopology } from './engine/hydraulicSolver';
import {
  AppTab,
  CanvasTool,
  HydraulicAlert,
  HydraulicLink,
  HydraulicNetwork,
  HydraulicNode,
  LinkDisplayMetric,
  NodeDisplayMetric,
  Point2D,
  SimulationResult,
  SolverMode,
  TcvnThresholds,
} from './types/hydraulic';

const STORAGE_KEY = 'thuy_luc_do_thi_network_v1';

function loadInitialNetwork(): HydraulicNetwork {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as HydraulicNetwork;
      if (parsed && Array.isArray(parsed.nodes) && Array.isArray(parsed.links)) {
        return parsed;
      }
    }
  } catch {
    // ignore corrupted local storage
  }
  return structuredClone(SAMPLE_NETWORK_URBAN_DMA);
}

export default function App() {
  const [network, setNetwork] = useState<HydraulicNetwork>(() => loadInitialNetwork());
  const [undoStack, setUndoStack] = useState<HydraulicNetwork[]>([]);
  const [redoStack, setRedoStack] = useState<HydraulicNetwork[]>([]);

  const [activeTab, setActiveTab] = useState<AppTab>('network');
  const [activeTool, setActiveTool] = useState<CanvasTool>('select');
  const [selectedElement, setSelectedElement] = useState<{
    type: 'node' | 'link';
    id: string;
  } | null>({ type: 'node', id: 'J5' });

  const [simulation, setSimulation] = useState<SimulationResult | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);

  // 24h playback state
  const [currentHour, setCurrentHour] = useState(12);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playSpeed, setPlaySpeed] = useState<1 | 2 | 4>(1);

  // Canvas view toggles
  const [showNodes, setShowNodes] = useState(true);
  const [showLinks, setShowLinks] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [showContours, setShowContours] = useState(false);
  const [nodeMetric, setNodeMetric] = useState<NodeDisplayMetric>('pressure');
  const [linkMetric, setLinkMetric] = useState<LinkDisplayMetric>('velocity');
  const [positionsLocked, setPositionsLocked] = useState(false);
  const [mobilePropsOpen, setMobilePropsOpen] = useState(false);

  // Menus & triggers
  const [openMenu, setOpenMenu] = useState<
    null | 'nodeTool' | 'linkTool' | 'samples' | 'import' | 'export' | 'display'
  >(null);
  const [zoomTrigger, setZoomTrigger] = useState<{
    action: 'in' | 'out' | 'fit';
    seq: number;
  } | null>(null);
  const [focusElementTrigger, setFocusElementTrigger] = useState<{
    type: 'node' | 'link';
    id: string;
    seq: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const importKindRef = useRef<'inp' | 'json'>('inp');

  // Persist network to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(network));
    } catch {
      // ignore storage quota errors
    }
  }, [network]);

  // Run simulation helper
  const executeSimulation = useCallback((targetNet: HydraulicNetwork) => {
    const errors = validateNetworkTopology(targetNet);
    if (errors.length > 0) {
      setValidationErrors(errors);
      return;
    }
    setValidationErrors([]);
    const res = runEpsSimulation(targetNet);
    setSimulation(res);
    setIsDirty(false);
  }, []);

  // Initial simulation on mount
  useEffect(() => {
    executeSimulation(network);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 24h Playback timer
  useEffect(() => {
    if (!isPlaying) return;
    const ms = playSpeed === 1 ? 850 : playSpeed === 2 ? 450 : 220;
    const id = window.setInterval(() => {
      setCurrentHour((h) => (h + 1) % 24);
    }, ms);
    return () => window.clearInterval(id);
  }, [isPlaying, playSpeed]);

  // Keyboard shortcuts (F9, F2, Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F9') {
        e.preventDefault();
        executeSimulation(network);
      } else if (e.key === 'F2') {
        e.preventDefault();
        setPositionsLocked((v) => !v);
      } else if (e.key === 'Escape') {
        setActiveTool('select');
        setOpenMenu(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [executeSimulation, network]);

  // Mutation helper with Undo/Redo
  const commitNetworkChange = useCallback(
    (updater: (prev: HydraulicNetwork) => HydraulicNetwork, autoSimulate = false) => {
      setNetwork((prev) => {
        setUndoStack((st) => [...st.slice(-24), structuredClone(prev)]);
        setRedoStack([]);
        const next = updater(structuredClone(prev));
        if (autoSimulate) {
          setTimeout(() => executeSimulation(next), 0);
        } else {
          setIsDirty(true);
        }
        return next;
      });
    },
    [executeSimulation]
  );

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((st) => st.slice(0, -1));
    setRedoStack((st) => [...st, structuredClone(network)]);
    setNetwork(previous);
    setIsDirty(true);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((st) => st.slice(0, -1));
    setUndoStack((st) => [...st, structuredClone(network)]);
    setNetwork(next);
    setIsDirty(true);
  };

  // Canvas editing callbacks
  const handleMoveNode = useCallback(
    (nodeId: string, x: number, y: number, recordUndo = false) => {
      if (recordUndo) {
        commitNetworkChange((prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) => (n.id === nodeId ? { ...n, x, y } : n)),
        }));
      } else {
        setNetwork((prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) => (n.id === nodeId ? { ...n, x, y } : n)),
        }));
      }
    },
    [commitNetworkChange]
  );

  const handleAddNode = useCallback(
    (type: 'junction' | 'reservoir' | 'tank', x: number, y: number) => {
      const prefix = type === 'junction' ? 'J' : type === 'reservoir' ? 'R' : 'T';
      let counter = network.nodes.length + 1;
      let candidate = `${prefix}${counter}`;
      const existing = new Set(network.nodes.map((n) => n.id));
      while (existing.has(candidate)) {
        counter++;
        candidate = `${prefix}${counter}`;
      }

      const newNode: HydraulicNode = {
        id: candidate,
        name: candidate,
        type,
        x,
        y,
        elevation: type === 'tank' ? 42 : type === 'reservoir' ? 5 : 11,
        designElevation: type === 'tank' ? 42 : type === 'reservoir' ? 5 : 11,
        baseDemand: type === 'junction' ? 10 : 0,
        patternId: type === 'junction' ? 'SH_24H' : 'CONST_1',
        emitterCoeff: type === 'junction' ? 0.08 : 0,
        requiredPressure: type === 'junction' ? network.tcvn.minPressure : 0,
        reservoirHead: type === 'reservoir' ? 12 : undefined,
        tankInitLevel: type === 'tank' ? 6 : undefined,
        tankMinLevel: type === 'tank' ? 1.5 : undefined,
        tankMaxLevel: type === 'tank' ? 10 : undefined,
        tankDiameter: type === 'tank' ? 12 : undefined,
      };

      commitNetworkChange((prev) => ({
        ...prev,
        nodes: [...prev.nodes, newNode],
      }));
      setSelectedElement({ type: 'node', id: newNode.id });
      setActiveTool('select');
    },
    [commitNetworkChange, network.nodes, network.tcvn.minPressure]
  );

  const handleAddLink = useCallback(
    (type: 'pipe' | 'pump' | 'prv', fromId: string, toId: string) => {
      const prefix = type === 'pipe' ? 'P' : type === 'pump' ? 'PUMP' : 'V';
      let counter = network.links.length + 1;
      let candidate = `${prefix}${counter}`;
      const existing = new Set(network.links.map((l) => l.id));
      while (existing.has(candidate)) {
        counter++;
        candidate = `${prefix}${counter}`;
      }

      const n1 = network.nodes.find((n) => n.id === fromId);
      const n2 = network.nodes.find((n) => n.id === toId);
      const dist =
        n1 && n2 ? Math.max(50, Math.round(Math.hypot(n2.x - n1.x, n2.y - n1.y) * 1.5)) : 300;

      const newLink: HydraulicLink = {
        id: candidate,
        name: type === 'prv' ? `${candidate}(PRV)` : candidate,
        type,
        fromId,
        toId,
        vertices: [],
        length: type === 'pipe' ? dist : 40,
        diameter: type === 'pipe' ? 200 : 250,
        roughness: 120,
        status: 'open',
        pumpCurveId: type === 'pump' ? network.curves[0]?.id ?? 'C_BOM1' : undefined,
        pumpSpeed: type === 'pump' ? 1.0 : undefined,
        pumpSchedule24h: type === 'pump' ? Array(24).fill(1.0) : undefined,
        prvSetting: type === 'prv' ? 24 : undefined,
        prvSchedule24h: type === 'prv' ? Array(24).fill(24) : undefined,
      };

      commitNetworkChange((prev) => ({
        ...prev,
        links: [...prev.links, newLink],
      }));
      setSelectedElement({ type: 'link', id: newLink.id });
      setActiveTool('select');
    },
    [commitNetworkChange, network.curves, network.links, network.nodes]
  );

  const handleDeleteElement = useCallback(
    (type: 'node' | 'link', id: string) => {
      commitNetworkChange((prev) => {
        if (type === 'node') {
          return {
            ...prev,
            nodes: prev.nodes.filter((n) => n.id !== id),
            links: prev.links.filter((l) => l.fromId !== id && l.toId !== id),
          };
        }
        return {
          ...prev,
          links: prev.links.filter((l) => l.id !== id),
        };
      });
      if (selectedElement?.id === id) setSelectedElement(null);
    },
    [commitNetworkChange, selectedElement]
  );

  const handleAddLinkVertex = useCallback(
    (linkId: string, point: Point2D) => {
      commitNetworkChange((prev) => ({
        ...prev,
        links: prev.links.map((l) =>
          l.id === linkId ? { ...l, vertices: [...l.vertices, point] } : l
        ),
      }));
    },
    [commitNetworkChange]
  );

  const handleMoveLinkVertex = useCallback((linkId: string, vertexIndex: number, point: Point2D) => {
    setNetwork((prev) => ({
      ...prev,
      links: prev.links.map((l) =>
        l.id === linkId
          ? {
              ...l,
              vertices: l.vertices.map((v, idx) => (idx === vertexIndex ? point : v)),
            }
          : l
      ),
    }));
  }, []);

  const handleUpdateNode = useCallback(
    (nodeId: string, patch: Partial<HydraulicNode>) => {
      commitNetworkChange((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) => (n.id === nodeId ? { ...n, ...patch } : n)),
      }));
    },
    [commitNetworkChange]
  );

  const handleUpdateLink = useCallback(
    (linkId: string, patch: Partial<HydraulicLink>) => {
      commitNetworkChange((prev) => ({
        ...prev,
        links: prev.links.map((l) => (l.id === linkId ? { ...l, ...patch } : l)),
      }));
    },
    [commitNetworkChange]
  );

  const handleRenameNode = useCallback(
    (oldId: string, newName: string) => {
      commitNetworkChange((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) => (n.id === oldId ? { ...n, name: newName } : n)),
      }));
    },
    [commitNetworkChange]
  );

  const handleRenameLink = useCallback(
    (oldId: string, newName: string) => {
      commitNetworkChange((prev) => ({
        ...prev,
        links: prev.links.map((l) => (l.id === oldId ? { ...l, name: newName } : l)),
      }));
    },
    [commitNetworkChange]
  );

  const handleLoadSample = (sample: HydraulicNetwork) => {
    const cloned = structuredClone(sample);
    setUndoStack((st) => [...st.slice(-20), structuredClone(network)]);
    setRedoStack([]);
    setNetwork(cloned);
    setSelectedElement(cloned.nodes[1] ? { type: 'node', id: cloned.nodes[1].id } : null);
    setOpenMenu(null);
    setTimeout(() => {
      executeSimulation(cloned);
      setZoomTrigger((z) => ({ action: 'fit', seq: (z?.seq ?? 0) + 1 }));
    }, 0);
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result ?? '');
        let imported: HydraulicNetwork;
        if (importKindRef.current === 'inp' || file.name.toLowerCase().endsWith('.inp')) {
          imported = parseEpanetInp(text, file.name);
        } else {
          imported = JSON.parse(text) as HydraulicNetwork;
        }
        if (!imported.nodes || !imported.links) {
          setValidationErrors(['Tệp nhập vào không chứa cấu trúc nút và ống hợp lệ.']);
          return;
        }
        setUndoStack((st) => [...st.slice(-20), structuredClone(network)]);
        setNetwork(imported);
        setSelectedElement(imported.nodes[0] ? { type: 'node', id: imported.nodes[0].id } : null);
        executeSimulation(imported);
        setZoomTrigger((z) => ({ action: 'fit', seq: (z?.seq ?? 0) + 1 }));
      } catch {
        setValidationErrors(['Không thể đọc tệp đã chọn. Vui lòng kiểm tra định dạng EPANET .inp hoặc .json.']);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleSolverModeChange = (mode: SolverMode) => {
    const updated = { ...network, solverMode: mode };
    setNetwork(updated);
    executeSimulation(updated);
  };

  const handleInspectAlert = (alert: HydraulicAlert) => {
    setActiveTab('network');
    setCurrentHour(alert.firstHour);
    setSelectedElement({ type: alert.elementType, id: alert.elementId });
    setFocusElementTrigger((f) => ({
      type: alert.elementType,
      id: alert.elementId,
      seq: (f?.seq ?? 0) + 1,
    }));
  };

  const handleApplyPsoSchedules = (
    pumpSchedules: Record<string, number[]>,
    prvSchedules: Record<string, number[]>,
    optimizedSim: SimulationResult
  ) => {
    setUndoStack((st) => [...st.slice(-20), structuredClone(network)]);
    setNetwork((prev) => ({
      ...prev,
      links: prev.links.map((l) => {
        if (pumpSchedules[l.id]) {
          return { ...l, pumpSchedule24h: pumpSchedules[l.id] };
        }
        if (prvSchedules[l.id]) {
          return { ...l, prvSchedule24h: prvSchedules[l.id] };
        }
        return l;
      }),
    }));
    setSimulation(optimizedSim);
    setIsDirty(false);
  };

  const handleResetSchedules = () => {
    commitNetworkChange((prev) => ({
      ...prev,
      links: prev.links.map((l) => {
        if (l.type === 'pump') {
          return { ...l, pumpSchedule24h: Array(24).fill(l.pumpSpeed ?? 1.0) };
        }
        if (l.type === 'prv') {
          return { ...l, prvSchedule24h: Array(24).fill(l.prvSetting ?? 22) };
        }
        return l;
      }),
    }), true);
  };

  const handleApplyTcvn = (nextTcvn: TcvnThresholds) => {
    const updated = { ...network, tcvn: nextTcvn };
    setNetwork(updated);
    executeSimulation(updated);
  };

  const currentStep = simulation?.hourly[currentHour] ?? null;

  return (
    <div className="h-screen w-screen flex flex-col bg-[#090D16] text-slate-100 overflow-hidden">
      {/* Hidden File Input for .INP / .JSON Import */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".inp,.json,.txt"
        onChange={handleFileImport}
        className="hidden"
      />

      {/* Top Navigation Bar */}
      <header className="h-13 shrink-0 border-b border-slate-800 bg-[#0D1320] px-3 md:px-5 flex items-center justify-between gap-3 md:gap-8">
        {/* Zone 1: Brand Title */}
        <div className="text-sm md:text-base font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
          Thủy Lực Đô Thị
        </div>

        {/* Zone 2: 5 Single-Line View Tabs (Desktop) */}
        <nav className="hidden md:flex items-center gap-6 overflow-x-auto">
          {[
            { id: 'network', label: 'Mạng lưới' },
            { id: 'analytics', label: 'Số liệu & Biểu đồ' },
            { id: 'pso', label: 'Tối ưu PSO' },
            { id: 'theory', label: 'Lý thuyết' },
            { id: 'tcvn', label: 'Tiêu chuẩn VN' },
          ].map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as AppTab)}
                className={`py-3.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-cyan-400 text-cyan-300'
                    : 'border-transparent text-slate-400 hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: PWA Install + Primary CTA */}
        <div className="flex items-center gap-2 shrink-0">
          <PwaInstallControl />
          <button
            onClick={() => executeSimulation(network)}
            className="flex items-center gap-1.5 px-3 md:px-4 py-1.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[36px] md:min-h-0"
          >
            <Zap className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Chạy Thủy Lực (F9)</span>
            <span className="sm:hidden">Chạy</span>
          </button>
        </div>
      </header>

      {/* Validation Error Banner (non-blocking) */}
      {validationErrors.length > 0 && (
        <div className="bg-rose-950/80 border-b border-rose-700/60 px-4 py-2 flex items-center justify-between text-xs text-rose-200">
          <span>✖ Lỗi mô hình: {validationErrors[0]}</span>
          <button
            onClick={() => setValidationErrors([])}
            className="text-rose-300 hover:text-white underline ml-4"
          >
            Đóng
          </button>
        </div>
      )}

      {/* Workspace Toolbar & Playback Bar (visible on Mạng lưới view) */}
      {activeTab === 'network' && (
        <>
          <div className="border-b border-slate-800 bg-[#111827] px-2 md:px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
            {/* Left CAD Editing Tools */}
            <div className="flex flex-wrap items-center gap-1">
              <button
                onClick={() => setActiveTool('select')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap ${
                  activeTool === 'select'
                    ? 'bg-cyan-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <MousePointer2 className="w-3.5 h-3.5" />
                Chọn
              </button>
              <button
                onClick={() => setActiveTool('pan')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap ${
                  activeTool === 'pan'
                    ? 'bg-cyan-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Hand className="w-3.5 h-3.5" />
                Kéo nền
              </button>

              <div className="h-4 w-px bg-slate-800 mx-1" />

              <button
                onClick={handleUndo}
                disabled={undoStack.length === 0}
                title="Hoàn tác"
                className="p-1.5 rounded text-slate-300 hover:bg-slate-800 disabled:opacity-35"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={handleRedo}
                disabled={redoStack.length === 0}
                title="Làm lại"
                className="p-1.5 rounded text-slate-300 hover:bg-slate-800 disabled:opacity-35"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>

              <div className="h-4 w-px bg-slate-800 mx-1" />

              {/* Add Node Dropdown */}
              <div className="relative">
                <button
                  onClick={() => setOpenMenu((m) => (m === 'nodeTool' ? null : 'nodeTool'))}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap ${
                    activeTool === 'add-junction' ||
                    activeTool === 'add-reservoir' ||
                    activeTool === 'add-tank'
                      ? 'bg-cyan-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <PlusCircle className="w-3.5 h-3.5 text-rose-400" />
                  Đặt Nút
                  <ChevronDown className="w-3 h-3" />
                </button>
                {openMenu === 'nodeTool' && (
                  <div className="absolute left-0 top-full mt-1 w-44 rounded border border-slate-700 bg-[#111827] shadow-xl z-30 py-1">
                    <button
                      onClick={() => {
                        setActiveTool('add-junction');
                        setOpenMenu(null);
                      }}
                      className="w-full text-left px-3 py-1.5 text-xs hover:bg-slate-800 text-slate-200"
                    >
                      Nút tiêu thụ (Junction)
                    </button>
                    <button
                      onClick={() => {
                        setActiveTool('add-reservoir');
                        setOpenMenu(null);
                      }}
                      className="w-full text-left px-3 py-1.5 text-xs hover:bg-slate-800 text-slate-200"
                    >
                      Bể chứa nguồn (Reservoir)
                    </button>
                    <button
                      onClick={() => {
                        setActiveTool('add-tank');
                        setOpenMenu(null);
                      }}
                      className="w-full text-left px-3 py-1.5 text-xs hover:bg-slate-800 text-slate-200"
                    >
                      Đài điều hòa (Tank)
                    </button>
                  </div>
                )}
              </div>

              {/* Add Link Dropdown */}
              <div className="relative">
                <button
                  onClick={() => setOpenMenu((m) => (m === 'linkTool' ? null : 'linkTool'))}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap ${
                    activeTool === 'add-pipe' ||
                    activeTool === 'add-pump' ||
                    activeTool === 'add-prv'
                      ? 'bg-cyan-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <GitBranch className="w-3.5 h-3.5 text-emerald-400" />
                  Vẽ Đoạn
                  <ChevronDown className="w-3 h-3" />
                </button>
                {openMenu === 'linkTool' && (
                  <div className="absolute left-0 top-full mt-1 w-44 rounded border border-slate-700 bg-[#111827] shadow-xl z-30 py-1">
                    <button
                      onClick={() => {
                        setActiveTool('add-pipe');
                        setOpenMenu(null);
                      }}
                      className="w-full text-left px-3 py-1.5 text-xs hover:bg-slate-800 text-slate-200"
                    >
                      Ống dẫn nước (Pipe)
                    </button>
                    <button
                      onClick={() => {
                        setActiveTool('add-pump');
                        setOpenMenu(null);
                      }}
                      className="w-full text-left px-3 py-1.5 text-xs hover:bg-slate-800 text-slate-200"
                    >
                      Trạm bơm (Pump)
                    </button>
                    <button
                      onClick={() => {
                        setActiveTool('add-prv');
                        setOpenMenu(null);
                      }}
                      className="w-full text-left px-3 py-1.5 text-xs hover:bg-slate-800 text-slate-200"
                    >
                      Van giảm áp (PRV)
                    </button>
                  </div>
                )}
              </div>

              <button
                onClick={() => setActiveTool('delete')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap ${
                  activeTool === 'delete'
                    ? 'bg-rose-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                Xóa
              </button>

              <button
                onClick={() => setPositionsLocked((v) => !v)}
                className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap ${
                  positionsLocked
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                {positionsLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                Khóa (F2)
              </button>

              <div className="h-4 w-px bg-slate-800 mx-1" />

              {/* DDA / PDA Mode Switch */}
              <div className="flex items-center bg-[#0B111E] rounded p-0.5 border border-slate-800">
                <button
                  onClick={() => handleSolverModeChange('DDA')}
                  className={`px-2 py-0.5 rounded text-[11px] font-mono ${
                    network.solverMode === 'DDA'
                      ? 'bg-cyan-600/25 text-cyan-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  DDA
                </button>
                <button
                  onClick={() => handleSolverModeChange('PDA')}
                  className={`px-2 py-0.5 rounded text-[11px] font-mono ${
                    network.solverMode === 'PDA'
                      ? 'bg-emerald-600/25 text-emerald-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  PDA
                </button>
              </div>
            </div>

            {/* Right File / Samples / Zoom / Display Tools */}
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Sample Networks */}
              <div className="relative">
                <button
                  onClick={() => setOpenMenu((m) => (m === 'samples' ? null : 'samples'))}
                  className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#0B111E] border border-slate-700 text-xs text-slate-200 hover:border-slate-500 whitespace-nowrap"
                >
                  Mạng mẫu
                  <ChevronDown className="w-3 h-3" />
                </button>
                {openMenu === 'samples' && (
                  <div className="absolute right-0 top-full mt-1 w-72 rounded border border-slate-700 bg-[#111827] shadow-xl z-30 py-1">
                    {SAMPLE_NETWORKS.map((s) => (
                      <button
                        key={s.name}
                        onClick={() => handleLoadSample(s)}
                        className="w-full text-left px-3 py-2 hover:bg-slate-800 border-b border-slate-800/60 last:border-0"
                      >
                        <div className="text-xs font-medium text-cyan-300">{s.name}</div>
                        <div className="text-[11px] text-slate-400 line-clamp-2 mt-0.5">
                          {s.description}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Import */}
              <div className="relative">
                <button
                  onClick={() => setOpenMenu((m) => (m === 'import' ? null : 'import'))}
                  className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#0B111E] border border-slate-700 text-xs text-slate-200 hover:border-slate-500 whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5 text-sky-400" />
                  Nhập
                  <ChevronDown className="w-3 h-3" />
                </button>
                {openMenu === 'import' && (
                  <div className="absolute right-0 top-full mt-1 w-48 rounded border border-slate-700 bg-[#111827] shadow-xl z-30 py-1">
                    <button
                      onClick={() => {
                        importKindRef.current = 'inp';
                        setOpenMenu(null);
                        fileInputRef.current?.click();
                      }}
                      className="w-full text-left px-3 py-1.5 text-xs hover:bg-slate-800 text-slate-200"
                    >
                      Nhập EPANET (.inp)
                    </button>
                    <button
                      onClick={() => {
                        importKindRef.current = 'json';
                        setOpenMenu(null);
                        fileInputRef.current?.click();
                      }}
                      className="w-full text-left px-3 py-1.5 text-xs hover:bg-slate-800 text-slate-200"
                    >
                      Nhập Dự án (.json)
                    </button>
                  </div>
                )}
              </div>

              {/* Export */}
              <div className="relative">
                <button
                  onClick={() => setOpenMenu((m) => (m === 'export' ? null : 'export'))}
                  className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#0B111E] border border-slate-700 text-xs text-slate-200 hover:border-slate-500 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-400" />
                  Xuất
                  <ChevronDown className="w-3 h-3" />
                </button>
                {openMenu === 'export' && (
                  <div className="absolute right-0 top-full mt-1 w-48 rounded border border-slate-700 bg-[#111827] shadow-xl z-30 py-1">
                    <button
                      onClick={() => {
                        downloadTextFile(exportToEpanetInp(network), 'mang-luoi-cap-nuoc.inp');
                        setOpenMenu(null);
                      }}
                      className="w-full text-left px-3 py-1.5 text-xs hover:bg-slate-800 text-slate-200"
                    >
                      Xuất EPANET (.inp)
                    </button>
                    <button
                      onClick={() => {
                        downloadTextFile(
                          JSON.stringify(network, null, 2),
                          'mang-luoi-cap-nuoc.json',
                          'application/json'
                        );
                        setOpenMenu(null);
                      }}
                      className="w-full text-left px-3 py-1.5 text-xs hover:bg-slate-800 text-slate-200"
                    >
                      Xuất Dự án (.json)
                    </button>
                  </div>
                )}
              </div>

              {/* Zoom controls */}
              <div className="flex items-center border border-slate-700 rounded bg-[#0B111E]">
                <button
                  onClick={() => setZoomTrigger((z) => ({ action: 'in', seq: (z?.seq ?? 0) + 1 }))}
                  title="Phóng to"
                  className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setZoomTrigger((z) => ({ action: 'out', seq: (z?.seq ?? 0) + 1 }))}
                  title="Thu nhỏ"
                  className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 border-l border-slate-700"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setZoomTrigger((z) => ({ action: 'fit', seq: (z?.seq ?? 0) + 1 }))}
                  title="Vừa khung"
                  className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 border-l border-slate-700"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Display Options */}
              <div className="relative">
                <button
                  onClick={() => setOpenMenu((m) => (m === 'display' ? null : 'display'))}
                  className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#0B111E] border border-slate-700 text-xs text-slate-200 hover:border-slate-500 whitespace-nowrap"
                >
                  <Eye className="w-3.5 h-3.5 text-slate-400" />
                  Hiển thị
                  <ChevronDown className="w-3 h-3" />
                </button>
                {openMenu === 'display' && (
                  <div className="absolute right-0 top-full mt-1 w-48 rounded border border-slate-700 bg-[#111827] shadow-xl z-30 p-2 space-y-1.5 text-xs">
                    <label className="flex items-center justify-between cursor-pointer">
                      <span>Nhãn thông số</span>
                      <input
                        type="checkbox"
                        checked={showLabels}
                        onChange={(e) => setShowLabels(e.target.checked)}
                        className="accent-cyan-500"
                      />
                    </label>
                    <label className="flex items-center justify-between cursor-pointer">
                      <span>Lưới tọa độ CAD</span>
                      <input
                        type="checkbox"
                        checked={showGrid}
                        onChange={(e) => setShowGrid(e.target.checked)}
                        className="accent-cyan-500"
                      />
                    </label>
                    <label className="flex items-center justify-between cursor-pointer">
                      <span>Đồng mức áp lực</span>
                      <input
                        type="checkbox"
                        checked={showContours}
                        onChange={(e) => setShowContours(e.target.checked)}
                        className="accent-cyan-500"
                      />
                    </label>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 24h Time-Series Playback Bar */}
          <div className="border-b border-slate-800 bg-[#0D1320] px-3 py-1.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2 flex-1 min-w-[320px]">
              <button
                onClick={() => setIsPlaying((p) => !p)}
                className={`flex items-center gap-1.5 px-3 py-1 rounded text-xs font-medium border transition-colors whitespace-nowrap ${
                  isPlaying
                    ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                    : 'bg-[#161F30] border-slate-700 text-slate-200 hover:border-cyan-500'
                }`}
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {isPlaying ? 'Tạm dừng' : 'Phát theo giờ'}
              </button>

              <button
                onClick={() => setCurrentHour((h) => (h + 23) % 24)}
                title="Lùi 1 giờ"
                className="p-1 rounded hover:bg-slate-800 text-slate-300"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>

              <input
                type="range"
                min={0}
                max={23}
                value={currentHour}
                onChange={(e) => setCurrentHour(parseInt(e.target.value))}
                className="flex-1 max-w-md accent-cyan-500 cursor-pointer"
              />

              <button
                onClick={() => setCurrentHour((h) => (h + 1) % 24)}
                title="Tiến 1 giờ"
                className="p-1 rounded hover:bg-slate-800 text-slate-300"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>

              <span className="px-2.5 py-0.5 rounded bg-[#161F30] border border-slate-700 text-xs font-mono tabular-nums text-cyan-300 whitespace-nowrap">
                {String(currentHour).padStart(2, '0')}:00 / 24:00 (t={currentHour}h)
              </span>

              <button
                onClick={() =>
                  setPlaySpeed((s) => (s === 1 ? 2 : s === 2 ? 4 : 1))
                }
                className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#161F30] border border-slate-700 text-xs font-mono text-slate-300 hover:border-slate-500"
              >
                <FastForward className="w-3 h-3" />
                {playSpeed}x
              </button>
            </div>

            {/* Summary Metrics + Quick PSO CTA */}
            <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-slate-300">
              {currentStep && (
                <span>
                  P nút: Min <strong className="text-slate-100">{currentStep.summary.minPressure.toFixed(1)}</strong> · TB{' '}
                  <strong className="text-slate-100">{currentStep.summary.avgPressure.toFixed(1)}</strong> · Max{' '}
                  <strong className="text-slate-100">{currentStep.summary.maxPressure.toFixed(1)} m</strong> · HS:{' '}
                  <strong className="text-cyan-300">x{currentStep.summary.demandMultiplier.toFixed(2)}</strong>
                </span>
              )}
              {simulation && (
                <span className="text-amber-400">
                  · {simulation.alerts.length} cảnh báo 24h
                </span>
              )}
              <button
                onClick={() => setActiveTab('pso')}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 font-sans font-medium whitespace-nowrap"
              >
                <Activity className="w-3.5 h-3.5" />
                Tối ưu PSO
              </button>
            </div>
          </div>
        </>
      )}

      {/* Main Content Area */}
      {activeTab === 'network' && (
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          <div className="flex-1 flex min-h-0 relative overflow-hidden">
            {/* Center Canvas + Floating Left Panel */}
            <div className="flex-1 relative min-w-0">
              <ColorLegendPanel
                network={network}
                simulation={simulation}
                currentHour={currentHour}
                showNodes={showNodes}
                onToggleShowNodes={setShowNodes}
                showLinks={showLinks}
                onToggleShowLinks={setShowLinks}
                showContours={showContours}
                onToggleShowContours={setShowContours}
                nodeMetric={nodeMetric}
                onChangeNodeMetric={setNodeMetric}
                linkMetric={linkMetric}
                onChangeLinkMetric={setLinkMetric}
                onJumpToElement={(type, id) => {
                  setSelectedElement({ type, id });
                  setFocusElementTrigger((f) => ({
                    type,
                    id,
                    seq: (f?.seq ?? 0) + 1,
                  }));
                }}
              />

              <NetworkCanvas
                network={network}
                stepResult={currentStep}
                currentHour={currentHour}
                activeTool={activeTool}
                selectedElement={selectedElement}
                onSelectElement={setSelectedElement}
                showNodes={showNodes}
                showLinks={showLinks}
                showLabels={showLabels}
                showGrid={showGrid}
                showContours={showContours}
                nodeMetric={nodeMetric}
                linkMetric={linkMetric}
                positionsLocked={positionsLocked}
                isDirty={isDirty}
                zoomTrigger={zoomTrigger}
                focusElementTrigger={focusElementTrigger}
                onMoveNode={handleMoveNode}
                onAddNode={handleAddNode}
                onAddLink={handleAddLink}
                onDeleteElement={handleDeleteElement}
                onAddLinkVertex={handleAddLinkVertex}
                onMoveLinkVertex={handleMoveLinkVertex}
              />

              {/* Mobile Floating Button to open Properties Bottom Sheet */}
              <button
                onClick={() => setMobilePropsOpen(true)}
                className="md:hidden absolute bottom-11 right-3 z-20 flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-[#111827]/95 px-3 py-2 text-xs font-semibold text-cyan-300 shadow-lg min-h-[44px]"
              >
                <Sliders className="w-4 h-4" />
                <span>
                  {selectedElement ? `Thuộc tính: ${selectedElement.id}` : 'Danh sách & Thuộc tính'}
                </span>
              </button>
            </div>

            {/* Desktop Right Properties Panel */}
            <div className="hidden md:flex h-full">
              <PropertiesPanel
                network={network}
                simulation={simulation}
                currentHour={currentHour}
                selectedElement={selectedElement}
                onSelectElement={setSelectedElement}
                onUpdateNode={handleUpdateNode}
                onUpdateLink={handleUpdateLink}
                onRenameNode={handleRenameNode}
                onRenameLink={handleRenameLink}
                onSelectHour={setCurrentHour}
              />
            </div>

            {/* Mobile Slide-Up Properties Bottom Sheet */}
            {mobilePropsOpen && (
              <div className="md:hidden fixed inset-0 z-40 bg-black/60 flex flex-col justify-end">
                <div className="h-[78vh] w-full rounded-t-2xl border-t border-slate-700 bg-[#111827] overflow-hidden flex flex-col shadow-2xl">
                  <div className="w-10 h-1 bg-slate-700 rounded-full mx-auto my-2 shrink-0" />
                  <div className="flex-1 min-h-0">
                    <PropertiesPanel
                      network={network}
                      simulation={simulation}
                      currentHour={currentHour}
                      selectedElement={selectedElement}
                      onSelectElement={setSelectedElement}
                      onUpdateNode={handleUpdateNode}
                      onUpdateLink={handleUpdateLink}
                      onRenameNode={handleRenameNode}
                      onRenameLink={handleRenameLink}
                      onSelectHour={setCurrentHour}
                      onCloseMobile={() => setMobilePropsOpen(false)}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Bottom Alerts Drawer */}
          <AlertsDrawer
            simulation={simulation}
            onInspectAlert={handleInspectAlert}
            onSelectHour={setCurrentHour}
          />
        </div>
      )}

      {activeTab === 'analytics' && (
        <AnalyticsView
          network={network}
          simulation={simulation}
          currentHour={currentHour}
          onSelectHour={setCurrentHour}
        />
      )}

      {activeTab === 'pso' && (
        <PsoOptimizationView
          network={network}
          baselineSimulation={simulation}
          onApplyOptimizedSchedules={handleApplyPsoSchedules}
          onResetSchedules={handleResetSchedules}
        />
      )}

      {activeTab === 'theory' && <TheoryView />}

      {activeTab === 'tcvn' && (
        <TcvnStandardView currentTcvn={network.tcvn} onApplyTcvn={handleApplyTcvn} />
      )}

      {/* Mobile Bottom Navigation Bar (Android Thumb Zone) */}
      <nav className="md:hidden h-14 shrink-0 border-t border-slate-800 bg-[#0D1320] grid grid-cols-5 items-center">
        {[
          { id: 'network', label: 'Mạng lưới', icon: Network },
          { id: 'analytics', label: 'Số liệu', icon: BarChart3 },
          { id: 'pso', label: 'PSO', icon: Activity },
          { id: 'theory', label: 'Lý thuyết', icon: BookOpen },
          { id: 'tcvn', label: 'TCVN 33', icon: ShieldCheck },
        ].map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id as AppTab)}
              className={`flex flex-col items-center justify-center h-full gap-0.5 text-[10px] font-medium transition-colors ${
                active ? 'text-cyan-400' : 'text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <OfflineIndicator />
    </div>
  );
}
