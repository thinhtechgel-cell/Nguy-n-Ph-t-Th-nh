import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CanvasTool,
  HourlyStepResult,
  HydraulicLink,
  HydraulicNetwork,
  HydraulicNode,
  LinkDisplayMetric,
  NodeDisplayMetric,
  Point2D,
} from '../types/hydraulic';
import { getLinkMetricColor, getNodeMetricColor } from '../utils/hydraulicColors';

interface NetworkCanvasProps {
  network: HydraulicNetwork;
  stepResult: HourlyStepResult | null;
  currentHour: number;
  activeTool: CanvasTool;
  selectedElement: { type: 'node' | 'link'; id: string } | null;
  onSelectElement: (sel: { type: 'node' | 'link'; id: string } | null) => void;
  showNodes: boolean;
  showLinks: boolean;
  showLabels: boolean;
  showGrid: boolean;
  showContours: boolean;
  nodeMetric: NodeDisplayMetric;
  linkMetric: LinkDisplayMetric;
  positionsLocked: boolean;
  isDirty: boolean;
  zoomTrigger: { action: 'in' | 'out' | 'fit'; seq: number } | null;
  focusElementTrigger: { type: 'node' | 'link'; id: string; seq: number } | null;
  onMoveNode: (nodeId: string, x: number, y: number, recordUndo?: boolean) => void;
  onAddNode: (type: 'junction' | 'reservoir' | 'tank', x: number, y: number) => void;
  onAddLink: (type: 'pipe' | 'pump' | 'prv', fromId: string, toId: string) => void;
  onDeleteElement: (type: 'node' | 'link', id: string) => void;
  onAddLinkVertex: (linkId: string, point: Point2D) => void;
  onMoveLinkVertex: (linkId: string, vertexIndex: number, point: Point2D) => void;
}

export const NetworkCanvas: React.FC<NetworkCanvasProps> = ({
  network,
  stepResult,
  currentHour,
  activeTool,
  selectedElement,
  onSelectElement,
  showNodes,
  showLinks,
  showLabels,
  showGrid,
  showContours,
  nodeMetric,
  linkMetric,
  positionsLocked,
  isDirty,
  zoomTrigger,
  focusElementTrigger,
  onMoveNode,
  onAddNode,
  onAddLink,
  onDeleteElement,
  onAddLinkVertex,
  onMoveLinkVertex,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [viewBox, setViewBox] = useState({ x: 0, y: 40, w: 1200, h: 680 });
  const [cursorWorld, setCursorWorld] = useState<Point2D>({ x: 500, y: 350 });
  const [linkDraftFrom, setLinkDraftFrom] = useState<string | null>(null);

  const [dragState, setDragState] = useState<
    | { kind: 'pan'; startClient: Point2D; startViewBox: typeof viewBox }
    | { kind: 'node'; nodeId: string; moved: boolean }
    | { kind: 'vertex'; linkId: string; index: number }
    | null
  >(null);

  const touchStateRef = useRef<
    | { kind: 'pan'; startClient: Point2D; startViewBox: typeof viewBox }
    | { kind: 'pinch'; startDist: number; startViewBox: typeof viewBox; midClient: Point2D }
    | null
  >(null);

  // Compute bounding box fit
  const fitToNetwork = useCallback(() => {
    if (network.nodes.length === 0) {
      setViewBox({ x: 0, y: 0, w: 1200, h: 680 });
      return;
    }
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    network.nodes.forEach((n) => {
      minX = Math.min(minX, n.x);
      maxX = Math.max(maxX, n.x);
      minY = Math.min(minY, n.y);
      maxY = Math.max(maxY, n.y);
    });
    const padX = 160;
    const padY = 120;
    const w = Math.max(maxX - minX + padX * 2, 650);
    const h = Math.max(maxY - minY + padY * 2, 420);
    setViewBox({
      x: minX - padX,
      y: minY - padY,
      w,
      h,
    });
  }, [network.nodes]);

  useEffect(() => {
    if (!zoomTrigger) return;
    if (zoomTrigger.action === 'fit') {
      fitToNetwork();
    } else {
      const factor = zoomTrigger.action === 'in' ? 0.82 : 1.22;
      setViewBox((vb) => {
        const nw = Math.max(300, Math.min(4000, vb.w * factor));
        const nh = Math.max(200, Math.min(2600, vb.h * factor));
        return {
          x: vb.x + (vb.w - nw) / 2,
          y: vb.y + (vb.h - nh) / 2,
          w: nw,
          h: nh,
        };
      });
    }
  }, [zoomTrigger, fitToNetwork]);

  useEffect(() => {
    if (!focusElementTrigger) return;
    let targetPt: Point2D | null = null;
    if (focusElementTrigger.type === 'node') {
      const n = network.nodes.find((x) => x.id === focusElementTrigger.id);
      if (n) targetPt = { x: n.x, y: n.y };
    } else {
      const l = network.links.find((x) => x.id === focusElementTrigger.id);
      if (l) {
        const n1 = network.nodes.find((x) => x.id === l.fromId);
        const n2 = network.nodes.find((x) => x.id === l.toId);
        if (n1 && n2) {
          targetPt = { x: (n1.x + n2.x) / 2, y: (n1.y + n2.y) / 2 };
        }
      }
    }
    if (targetPt) {
      setViewBox((vb) => ({
        ...vb,
        x: targetPt!.x - vb.w / 2,
        y: targetPt!.y - vb.h / 2,
      }));
    }
  }, [focusElementTrigger, network.nodes, network.links]);

  // Clear draft link when switching tools
  useEffect(() => {
    if (!activeTool.startsWith('add-')) {
      setLinkDraftFrom(null);
    }
  }, [activeTool]);

  const clientToWorld = useCallback(
    (clientX: number, clientY: number): Point2D => {
      const svg = svgRef.current;
      if (!svg) return { x: 0, y: 0 };
      const rect = svg.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
      const rx = (clientX - rect.left) / rect.width;
      const ry = (clientY - rect.top) / rect.height;
      return {
        x: viewBox.x + rx * viewBox.w,
        y: viewBox.y + ry * viewBox.h,
      };
    },
    [viewBox]
  );

  const nodeMap = useMemo(() => {
    const m = new Map<string, HydraulicNode>();
    network.nodes.forEach((n) => m.set(n.id, n));
    return m;
  }, [network.nodes]);

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 0.9 : 1.11;
    const worldPt = clientToWorld(e.clientX, e.clientY);
    setViewBox((vb) => {
      const nw = Math.max(300, Math.min(4000, vb.w * factor));
      const nh = Math.max(200, Math.min(2600, vb.h * factor));
      const rx = (worldPt.x - vb.x) / vb.w;
      const ry = (worldPt.y - vb.y) / vb.h;
      return {
        x: worldPt.x - rx * nw,
        y: worldPt.y - ry * nh,
        w: nw,
        h: nh,
      };
    });
  };

  const handleSvgMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    // Right or middle click always pans, or left click when tool === 'pan'
    if (e.button === 1 || e.button === 2 || (e.button === 0 && activeTool === 'pan')) {
      e.preventDefault();
      setDragState({
        kind: 'pan',
        startClient: { x: e.clientX, y: e.clientY },
        startViewBox: { ...viewBox },
      });
      return;
    }

    if (e.button !== 0) return;

    const pt = clientToWorld(e.clientX, e.clientY);
    if (
      activeTool === 'add-junction' ||
      activeTool === 'add-reservoir' ||
      activeTool === 'add-tank'
    ) {
      const nodeType =
        activeTool === 'add-junction'
          ? 'junction'
          : activeTool === 'add-reservoir'
          ? 'reservoir'
          : 'tank';
      onAddNode(nodeType, Math.round(pt.x), Math.round(pt.y));
      return;
    }

    if (activeTool === 'select') {
      // Clicked on empty background
      onSelectElement(null);
      setLinkDraftFrom(null);
    }
  };

  const handleSvgMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const worldPt = clientToWorld(e.clientX, e.clientY);
    setCursorWorld(worldPt);

    if (!dragState) return;
    if (dragState.kind === 'pan') {
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const dx = ((e.clientX - dragState.startClient.x) / rect.width) * dragState.startViewBox.w;
      const dy = ((e.clientY - dragState.startClient.y) / rect.height) * dragState.startViewBox.h;
      setViewBox({
        ...dragState.startViewBox,
        x: dragState.startViewBox.x - dx,
        y: dragState.startViewBox.y - dy,
      });
    } else if (dragState.kind === 'node') {
      onMoveNode(dragState.nodeId, Math.round(worldPt.x), Math.round(worldPt.y), false);
      setDragState({ ...dragState, moved: true });
    } else if (dragState.kind === 'vertex') {
      onMoveLinkVertex(dragState.linkId, dragState.index, {
        x: Math.round(worldPt.x),
        y: Math.round(worldPt.y),
      });
    }
  };

  const handleSvgMouseUp = () => {
    if (dragState?.kind === 'node' && dragState.moved) {
      const n = nodeMap.get(dragState.nodeId);
      if (n) onMoveNode(n.id, n.x, n.y, true);
    }
    setDragState(null);
  };

  const handleNodeMouseDown = (e: React.MouseEvent, node: HydraulicNode) => {
    e.stopPropagation();
    if (e.button === 2 || e.button === 1 || activeTool === 'pan') return;

    if (activeTool === 'delete') {
      onDeleteElement('node', node.id);
      return;
    }

    if (activeTool === 'add-pipe' || activeTool === 'add-pump' || activeTool === 'add-prv') {
      if (!linkDraftFrom) {
        setLinkDraftFrom(node.id);
      } else if (linkDraftFrom !== node.id) {
        const lType =
          activeTool === 'add-pipe' ? 'pipe' : activeTool === 'add-pump' ? 'pump' : 'prv';
        onAddLink(lType, linkDraftFrom, node.id);
        setLinkDraftFrom(null);
      } else {
        setLinkDraftFrom(null);
      }
      return;
    }

    onSelectElement({ type: 'node', id: node.id });
    if (activeTool === 'select' && !positionsLocked && !node.locked) {
      setDragState({ kind: 'node', nodeId: node.id, moved: false });
    }
  };

  const handleLinkClick = (e: React.MouseEvent, link: HydraulicLink) => {
    e.stopPropagation();
    if (activeTool === 'delete') {
      onDeleteElement('link', link.id);
      return;
    }
    onSelectElement({ type: 'link', id: link.id });
  };

  const handleLinkDoubleClick = (e: React.MouseEvent, link: HydraulicLink) => {
    e.stopPropagation();
    if (activeTool !== 'select' || positionsLocked) return;
    const pt = clientToWorld(e.clientX, e.clientY);
    onAddLinkVertex(link.id, { x: Math.round(pt.x), y: Math.round(pt.y) });
  };

  const handleTouchStart = (e: React.TouchEvent<SVGSVGElement>) => {
    if (e.touches.length === 1) {
      const t = e.touches[0];
      touchStateRef.current = {
        kind: 'pan',
        startClient: { x: t.clientX, y: t.clientY },
        startViewBox: { ...viewBox },
      };
    } else if (e.touches.length === 2) {
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      touchStateRef.current = {
        kind: 'pinch',
        startDist: Math.max(dist, 10),
        startViewBox: { ...viewBox },
        midClient: {
          x: (t1.clientX + t2.clientX) / 2,
          y: (t1.clientY + t2.clientY) / 2,
        },
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent<SVGSVGElement>) => {
    const ts = touchStateRef.current;
    const svg = svgRef.current;
    if (!ts || !svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    if (ts.kind === 'pan' && e.touches.length === 1) {
      const t = e.touches[0];
      const dx = ((t.clientX - ts.startClient.x) / rect.width) * ts.startViewBox.w;
      const dy = ((t.clientY - ts.startClient.y) / rect.height) * ts.startViewBox.h;
      setViewBox({
        ...ts.startViewBox,
        x: ts.startViewBox.x - dx,
        y: ts.startViewBox.y - dy,
      });
    } else if (ts.kind === 'pinch' && e.touches.length === 2) {
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const curDist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      const scale = ts.startDist / Math.max(curDist, 10);
      const nw = Math.max(300, Math.min(4000, ts.startViewBox.w * scale));
      const nh = Math.max(200, Math.min(2600, ts.startViewBox.h * scale));
      const rx = (ts.midClient.x - rect.left) / rect.width;
      const ry = (ts.midClient.y - rect.top) / rect.height;
      const anchorX = ts.startViewBox.x + rx * ts.startViewBox.w;
      const anchorY = ts.startViewBox.y + ry * ts.startViewBox.h;
      setViewBox({
        x: anchorX - rx * nw,
        y: anchorY - ry * nh,
        w: nw,
        h: nh,
      });
    }
  };

  const handleTouchEnd = () => {
    touchStateRef.current = null;
  };

  const cursorClass =
    activeTool === 'pan' || dragState?.kind === 'pan'
      ? 'cursor-grab active:cursor-grabbing'
      : activeTool === 'delete'
      ? 'cursor-not-allowed'
      : activeTool.startsWith('add-')
      ? 'cursor-crosshair'
      : 'cursor-default';

  const draftFromNode = linkDraftFrom ? nodeMap.get(linkDraftFrom) : null;

  return (
    <div className="relative w-full h-full bg-[#090D16] overflow-hidden select-none">
      <svg
        ref={svgRef}
        className={`w-full h-full touch-none ${cursorClass}`}
        viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
        onWheel={handleWheel}
        onMouseDown={handleSvgMouseDown}
        onMouseMove={handleSvgMouseMove}
        onMouseUp={handleSvgMouseUp}
        onMouseLeave={handleSvgMouseUp}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onContextMenu={(e) => e.preventDefault()}
      >
        <defs>
          <pattern id="cad-minor-grid" width="25" height="25" patternUnits="userSpaceOnUse">
            <path
              d="M 25 0 L 0 0 0 25"
              fill="none"
              stroke="#121A2B"
              strokeWidth="0.7"
            />
          </pattern>
          <pattern id="cad-major-grid" width="125" height="125" patternUnits="userSpaceOnUse">
            <rect width="125" height="125" fill="url(#cad-minor-grid)" />
            <path
              d="M 125 0 L 0 0 0 125"
              fill="none"
              stroke="#1B2740"
              strokeWidth="1.1"
            />
          </pattern>
          <filter id="contour-blur" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="32" />
          </filter>
        </defs>

        {/* CAD Grid */}
        {showGrid && (
          <rect
            x={viewBox.x - 1000}
            y={viewBox.y - 1000}
            width={viewBox.w + 2000}
            height={viewBox.h + 2000}
            fill="url(#cad-major-grid)"
          />
        )}

        {/* Optional Pressure Contour Halo */}
        {showContours && stepResult && (
          <g opacity={0.28} filter="url(#contour-blur)" pointerEvents="none">
            {network.nodes.map((node) => {
              const nr = stepResult.nodes[node.id];
              if (!nr) return null;
              const val =
                nodeMetric === 'pressure'
                  ? nr.pressure
                  : nodeMetric === 'head'
                  ? nr.head
                  : nr.demandActual;
              const col = getNodeMetricColor(val, nodeMetric, network.tcvn);
              return <circle key={`c-${node.id}`} cx={node.x} cy={node.y} r={95} fill={col} />;
            })}
          </g>
        )}

        {/* Links (Pipes, Pumps, PRVs) */}
        {showLinks &&
          network.links.map((link) => {
            const nFrom = nodeMap.get(link.fromId);
            const nTo = nodeMap.get(link.toId);
            if (!nFrom || !nTo) return null;

            const pts: Point2D[] = [
              { x: nFrom.x, y: nFrom.y },
              ...link.vertices,
              { x: nTo.x, y: nTo.y },
            ];
            const pathD = pts
              .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x} ${p.y}`)
              .join(' ');

            // Midpoint & direction for symbol + flow arrow
            const midSegIdx = Math.floor((pts.length - 1) / 2);
            const pA = pts[midSegIdx];
            const pB = pts[midSegIdx + 1];
            const midX = (pA.x + pB.x) / 2;
            const midY = (pA.y + pB.y) / 2;
            const segAngleDeg = (Math.atan2(pB.y - pA.y, pB.x - pA.x) * 180) / Math.PI;

            const lr = stepResult?.links[link.id];
            const flow = lr?.flow ?? 0;
            const vel = lr?.velocity ?? 0;
            const isOffOrClosed =
              link.status === 'closed' || lr?.state === 'pump_off_check' || lr?.state === 'closed';

            const metricVal =
              linkMetric === 'velocity'
                ? vel
                : linkMetric === 'flow'
                ? flow
                : lr?.unitHeadloss ?? 0;

            let strokeColor = lr
              ? getLinkMetricColor(metricVal, linkMetric, network.tcvn, isOffOrClosed)
              : '#64748B';

            if (link.type === 'pump' && !isOffOrClosed) {
              strokeColor = '#F59E0B';
            } else if (link.type === 'prv' && !isOffOrClosed) {
              strokeColor = lr?.state === 'active_prv' ? '#A855F7' : '#38BDF8';
            }

            const isSelected =
              selectedElement?.type === 'link' && selectedElement.id === link.id;
            const arrowAngle = flow >= 0 ? segAngleDeg : segAngleDeg + 180;

            const metricText = lr
              ? linkMetric === 'velocity'
                ? `${vel.toFixed(2)} m/s`
                : linkMetric === 'flow'
                ? `${Math.abs(flow).toFixed(1)} L/s`
                : `${lr.unitHeadloss.toFixed(2)} m/km`
              : `D${link.diameter}`;

            const pumpSpeedAtHour =
              link.pumpSchedule24h?.[currentHour] ?? link.pumpSpeed ?? 1.0;
            const prvSetAtHour =
              link.prvSchedule24h?.[currentHour] ?? link.prvSetting ?? 22;

            return (
              <g
                key={link.id}
                className="cursor-pointer"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => handleLinkClick(e, link)}
                onDoubleClick={(e) => handleLinkDoubleClick(e, link)}
              >
                {/* Invisible wider hit target */}
                <path d={pathD} fill="none" stroke="transparent" strokeWidth={18} />

                {/* Selection glow */}
                {isSelected && (
                  <path
                    d={pathD}
                    fill="none"
                    stroke="#06B6D4"
                    strokeWidth={8}
                    strokeOpacity={0.38}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}

                {/* Main pipe line */}
                <path
                  d={pathD}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={link.type === 'pipe' ? 3.2 : 3.6}
                  strokeDasharray={isOffOrClosed ? '6 4' : undefined}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {/* Flow direction chevron */}
                {lr && Math.abs(flow) > 0.02 && link.type === 'pipe' && (
                  <g transform={`translate(${midX}, ${midY}) rotate(${arrowAngle})`}>
                    <polygon
                      points="7,0 -4,-5 -2,0 -4,5"
                      fill={strokeColor}
                      stroke="#090D16"
                      strokeWidth={1}
                    />
                  </g>
                )}

                {/* Pump symbol */}
                {link.type === 'pump' && (
                  <g transform={`translate(${midX}, ${midY})`}>
                    <circle
                      r={14}
                      fill="#111827"
                      stroke={isOffOrClosed ? '#64748B' : '#F59E0B'}
                      strokeWidth={2.5}
                    />
                    <polygon
                      points="-5,-6 7,0 -5,6"
                      fill={isOffOrClosed ? '#64748B' : '#F59E0B'}
                      transform={`rotate(${segAngleDeg})`}
                    />
                    {showLabels && (
                      <text
                        y={-21}
                        textAnchor="middle"
                        className="fill-amber-300 text-[11px] font-mono font-semibold"
                      >
                        {link.name} {pumpSpeedAtHour !== 1 ? `(x${pumpSpeedAtHour.toFixed(2)})` : ''}
                      </text>
                    )}
                    {link.zoneLabel && showLabels && (
                      <text
                        y={-36}
                        textAnchor="middle"
                        className="fill-slate-400 text-[10px] italic"
                      >
                        {link.zoneLabel}
                      </text>
                    )}
                  </g>
                )}

                {/* PRV Valve bowtie symbol */}
                {link.type === 'prv' && (
                  <g transform={`translate(${midX}, ${midY}) rotate(${segAngleDeg})`}>
                    <polygon
                      points="-11,-7 0,0 -11,7"
                      fill="#111827"
                      stroke="#A855F7"
                      strokeWidth={2}
                    />
                    <polygon
                      points="11,-7 0,0 11,7"
                      fill="#111827"
                      stroke="#A855F7"
                      strokeWidth={2}
                    />
                    <line x1="0" y1="0" x2="0" y2="-11" stroke="#A855F7" strokeWidth={1.8} />
                    <rect x="-5" y="-15" width="10" height="4" fill="#A855F7" rx={1} />
                  </g>
                )}

                {/* Pipe / PRV Label */}
                {showLabels && link.type !== 'pump' && (
                  <g transform={`translate(${midX}, ${midY - (link.type === 'prv' ? 22 : 12)})`}>
                    <text
                      textAnchor="middle"
                      className="text-[11px] font-mono font-medium"
                      fill={strokeColor}
                      stroke="#090D16"
                      strokeWidth={3}
                      paintOrder="stroke"
                    >
                      {link.type === 'prv'
                        ? `${link.name} (${prvSetAtHour.toFixed(1)}m · ${vel.toFixed(2)} m/s)`
                        : `${link.name}: ${metricText}`}
                    </text>
                    {link.zoneLabel && (
                      <text
                        y={-15}
                        textAnchor="middle"
                        className="fill-slate-400 text-[10px] italic"
                      >
                        {link.zoneLabel}
                      </text>
                    )}
                  </g>
                )}

                {/* Editable vertices when selected */}
                {isSelected &&
                  !positionsLocked &&
                  link.vertices.map((v, vIdx) => (
                    <circle
                      key={`v-${link.id}-${vIdx}`}
                      cx={v.x}
                      cy={v.y}
                      r={5}
                      fill="#06B6D4"
                      stroke="#090D16"
                      strokeWidth={1.5}
                      className="cursor-move"
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        setDragState({ kind: 'vertex', linkId: link.id, index: vIdx });
                      }}
                    />
                  ))}
              </g>
            );
          })}

        {/* Rubber-band line when drawing new link */}
        {draftFromNode && (
          <line
            x1={draftFromNode.x}
            y1={draftFromNode.y}
            x2={cursorWorld.x}
            y2={cursorWorld.y}
            stroke="#06B6D4"
            strokeWidth={2.5}
            strokeDasharray="6 4"
            pointerEvents="none"
          />
        )}

        {/* Nodes */}
        {showNodes &&
          network.nodes.map((node) => {
            const nr = stepResult?.nodes[node.id];
            const isSelected =
              selectedElement?.type === 'node' && selectedElement.id === node.id;
            const isDraftSource = linkDraftFrom === node.id;

            const metricVal = nr
              ? nodeMetric === 'pressure'
                ? nr.pressure
                : nodeMetric === 'head'
                ? nr.head
                : nr.demandActual
              : 0;
            const nodeColor = nr
              ? getNodeMetricColor(metricVal, nodeMetric, network.tcvn)
              : '#94A3B8';

            return (
              <g
                key={node.id}
                transform={`translate(${node.x}, ${node.y})`}
                className="cursor-pointer"
                onMouseDown={(e) => handleNodeMouseDown(e, node)}
              >
                {/* Selection / Draft ring */}
                {(isSelected || isDraftSource) && (
                  <circle
                    r={node.type === 'junction' ? 14 : 22}
                    fill="none"
                    stroke="#06B6D4"
                    strokeWidth={2.5}
                    strokeDasharray={isDraftSource ? '4 3' : undefined}
                  />
                )}

                {node.type === 'reservoir' && (
                  <g>
                    <rect
                      x={-16}
                      y={-12}
                      width={32}
                      height={24}
                      rx={3}
                      fill="#0C1E35"
                      stroke="#38BDF8"
                      strokeWidth={2}
                    />
                    <path
                      d="M -11 -2 Q -5 -6 0 -2 T 11 -2 M -11 4 Q -5 0 0 4 T 11 4"
                      fill="none"
                      stroke="#38BDF8"
                      strokeWidth={1.8}
                    />
                  </g>
                )}

                {node.type === 'tank' && (
                  <g>
                    <rect
                      x={-14}
                      y={-15}
                      width={28}
                      height={24}
                      rx={2}
                      fill="#16102B"
                      stroke="#EF4444"
                      strokeWidth={2}
                    />
                    {/* Tank level fill */}
                    {(() => {
                      const lvl = nr?.tankLevel ?? node.tankInitLevel ?? 5;
                      const maxL = node.tankMaxLevel ?? 10;
                      const pct = Math.max(0.1, Math.min(1, lvl / maxL));
                      const hFill = 20 * pct;
                      return (
                        <rect
                          x={-11}
                          y={7 - hFill}
                          width={22}
                          height={hFill}
                          fill="#0EA5E9"
                          fillOpacity={0.55}
                        />
                      );
                    })()}
                    <line x1={-10} y1={9} x2={-13} y2={16} stroke="#EF4444" strokeWidth={2} />
                    <line x1={10} y1={9} x2={13} y2={16} stroke="#EF4444" strokeWidth={2} />
                  </g>
                )}

                {node.type === 'junction' && (
                  <circle
                    r={7.5}
                    fill={nodeColor}
                    stroke="#090D16"
                    strokeWidth={2}
                  />
                )}

                {/* Node labels */}
                {showLabels && (
                  <g>
                    <text
                      y={node.type === 'junction' ? -13 : -20}
                      textAnchor="middle"
                      className="fill-slate-100 text-[12px] font-mono font-semibold"
                      stroke="#090D16"
                      strokeWidth={3}
                      paintOrder="stroke"
                    >
                      {node.name}
                    </text>

                    {nr && node.type === 'junction' && (
                      <text
                        y={20}
                        textAnchor="middle"
                        fill={nodeColor}
                        className="text-[11px] font-mono font-medium"
                        stroke="#090D16"
                        strokeWidth={3}
                        paintOrder="stroke"
                      >
                        {nodeMetric === 'pressure'
                          ? `P=${nr.pressure.toFixed(1)} m`
                          : nodeMetric === 'head'
                          ? `H=${nr.head.toFixed(1)} m`
                          : `Q=${nr.demandActual.toFixed(1)} L/s`}
                      </text>
                    )}

                    {nr && node.type === 'tank' && (
                      <text
                        y={28}
                        textAnchor="middle"
                        className="fill-rose-400 text-[11px] font-mono font-medium"
                        stroke="#090D16"
                        strokeWidth={3}
                        paintOrder="stroke"
                      >
                        L={(nr.tankLevel ?? 0).toFixed(1)} m
                      </text>
                    )}

                    {node.type === 'reservoir' && (
                      <text
                        y={24}
                        textAnchor="middle"
                        className="fill-sky-400 text-[11px] font-mono"
                        stroke="#090D16"
                        strokeWidth={3}
                        paintOrder="stroke"
                      >
                        H={(node.reservoirHead ?? node.elevation).toFixed(1)} m
                      </text>
                    )}
                  </g>
                )}
              </g>
            );
          })}
      </svg>

      {/* Top-right Solver Status Indicator */}
      <div className="pointer-events-none absolute top-3 right-3 flex items-center gap-2 rounded-md border border-slate-800 bg-[#111827]/90 px-3 py-1.5 text-xs font-mono">
        {isDirty ? (
          <span className="text-amber-400">▲ Đã sửa sơ đồ · Cần chạy lại (F9)</span>
        ) : stepResult ? (
          <span className="text-emerald-400">
            ● Đã giải {network.solverMode}-EPS ({stepResult.iterations} bước lặp)
          </span>
        ) : (
          <span className="text-slate-400">○ Chưa chạy mô phỏng</span>
        )}
      </div>

      {/* Bottom-left CAD Instruction Strip */}
      <div className="pointer-events-none absolute bottom-3 left-3 hidden md:flex items-center gap-2 rounded-md border border-slate-800/90 bg-[#111827]/85 px-3 py-1 text-[11px] text-slate-400">
        <span>
          {activeTool === 'select' &&
            'Chọn: Nhấp sửa thuộc tính · Kéo nút để dời · Nhấp đúp ống thêm điểm uốn · Chuột phải để kéo nền'}
          {activeTool === 'pan' && 'Kéo nền: Giữ chuột trái để di chuyển bản vẽ · Cuộn chuột để thu phóng'}
          {activeTool === 'add-junction' && 'Đặt Nút: Nhấp lên lưới tọa độ để thêm nút tiêu thụ mới'}
          {activeTool === 'add-reservoir' && 'Đặt Bể chứa: Nhấp lên lưới tọa độ để thêm nguồn cấp nước'}
          {activeTool === 'add-tank' && 'Đặt Đài nước: Nhấp lên lưới tọa độ để thêm đài điều hòa'}
          {(activeTool === 'add-pipe' || activeTool === 'add-pump' || activeTool === 'add-prv') &&
            (linkDraftFrom
              ? `Đang nối từ ${linkDraftFrom} — Nhấp nút đích để hoàn tất đoạn`
              : 'Vẽ Đoạn: Nhấp chọn nút đầu, sau đó nhấp nút cuối')}
          {activeTool === 'delete' && 'Xóa: Nhấp vào nút hoặc đoạn ống để xóa khỏi mạng lưới'}
        </span>
      </div>

      {/* Bottom-right Live World Coordinates */}
      <div className="pointer-events-none absolute bottom-3 right-3 rounded-md border border-slate-800 bg-[#111827]/90 px-3 py-1 text-[11px] font-mono tabular-nums text-slate-300">
        X: {cursorWorld.x.toFixed(1)} · Y: {(-cursorWorld.y).toFixed(1)} m
      </div>
    </div>
  );
};
