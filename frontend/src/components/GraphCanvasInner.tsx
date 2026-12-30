"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ForceGraph2D, {
  type ForceGraphMethods,
  type LinkObject,
  type NodeObject,
} from "react-force-graph-2d";
import { Maximize2, Minus, Plus } from "lucide-react";
import type { PageEdge, PageNode } from "@/types/graph";

export interface GraphFocusRequest {
  nodeId: string;
  nonce: number;
}

export interface GraphCanvasProps {
  nodes: PageNode[];
  edges: PageEdge[];
  rootUrl: string | null;
  hideBoilerplate: boolean;
  selectedNodeId: string | null;
  matchedNodeIds: Set<string>;
  hasActiveSearch: boolean;
  focusRequest: GraphFocusRequest | null;
  autoFitNonce: number;
  onSelectNode: (node: PageNode | null) => void;
  onRegisterPngExporter?: (exporter: (() => string | null) | null) => void;
}

type ForcePageNode = NodeObject<PageNode>;
type ForcePageLink = LinkObject<PageNode, { is_boilerplate: boolean }>;

interface RectBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 5.5;

export function getNodeColor(node: PageNode): string {
  if (node.is_broken) return "#EF4444";
  if (node.depth === 0) return "#F59E0B";
  if (node.depth === 1) return "#06B6D4";
  if (node.depth === 2) return "#6366F1";
  return "#A855F7";
}

export function getNodeRadius(node: PageNode): number {
  const scaled = Math.min(14, 4.5 + Math.sqrt(Math.max(0, node.in_degree)) * 1.9);
  // Keep root node visually prominent so it is never overshadowed by child hubs
  if (node.depth === 0) {
    return Math.max(9.5, scaled);
  }
  return scaled;
}

function resolveEndpointId(endpoint: string | number | ForcePageNode | undefined): string {
  if (!endpoint) return "";
  if (typeof endpoint === "string") return endpoint;
  if (typeof endpoint === "number") return String(endpoint);
  return String(endpoint.id ?? "");
}

function truncateLabel(text: string, maxLen = 26): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1)}…`;
}

function boxesOverlap(a: RectBox, b: RectBox, margin = 2): boolean {
  return !(
    a.x2 + margin < b.x1 ||
    a.x1 - margin > b.x2 ||
    a.y2 + margin < b.y1 ||
    a.y1 - margin > b.y2
  );
}

export default function GraphCanvasInner({
  nodes,
  edges,
  rootUrl,
  hideBoilerplate,
  selectedNodeId,
  matchedNodeIds,
  hasActiveSearch,
  focusRequest,
  autoFitNonce,
  onSelectNode,
  onRegisterPngExporter,
}: GraphCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fgRef = useRef<ForceGraphMethods<ForcePageNode, ForcePageLink> | undefined>(
    undefined
  );
  const positionCacheRef = useRef<
    Map<string, { x?: number; y?: number; vx?: number; vy?: number }>
  >(new Map());
  const placedLabelBoxesRef = useRef<RectBox[]>([]);
  const prevHideBoilerplateRef = useRef<boolean>(hideBoilerplate);
  const didInitialSingleFitRef = useRef<boolean>(false);

  const [dimensions, setDimensions] = useState<{ width: number; height: number }>({
    width: 1200,
    height: 800,
  });
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);

  // Track container dimensions cleanly
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setDimensions({
          width: Math.floor(rect.width),
          height: Math.floor(rect.height),
        });
      }
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Build stable graphData while preserving simulation coordinates
  const graphData = useMemo(() => {
    const visibleNodeIds = new Set(nodes.map((n) => n.id));
    const cache = positionCacheRef.current;

    const graphNodes: ForcePageNode[] = nodes.map((node) => {
      const cached = cache.get(node.id);
      if (cached && Number.isFinite(cached.x) && Number.isFinite(cached.y)) {
        return {
          ...node,
          x: cached.x,
          y: cached.y,
          vx: cached.vx,
          vy: cached.vy,
        };
      }
      if (node.depth === 0) {
        return { ...node, x: 0, y: 0 };
      }
      return { ...node };
    });

    const graphLinks: ForcePageLink[] = edges
      .filter((edge) => {
        if (hideBoilerplate && edge.is_boilerplate) return false;
        return visibleNodeIds.has(edge.source) && visibleNodeIds.has(edge.target);
      })
      .map((edge) => ({
        source: edge.source,
        target: edge.target,
        is_boilerplate: edge.is_boilerplate,
      }));

    return { nodes: graphNodes, links: graphLinks };
  }, [nodes, edges, hideBoilerplate]);

  // Clear coordinate cache when switching to a completely new crawl root
  useEffect(() => {
    positionCacheRef.current.clear();
    didInitialSingleFitRef.current = false;
  }, [rootUrl]);

  // Safe bounded camera fit that handles 1-node graphs and narrow mobile viewports properly
  const safeZoomToFit = useCallback(
    (durationMs = 450) => {
      const fg = fgRef.current;
      const currentNodes = graphData.nodes;
      if (!fg || currentNodes.length === 0) return;

      const positioned = currentNodes.filter(
        (n) => typeof n.x === "number" && typeof n.y === "number" && Number.isFinite(n.x) && Number.isFinite(n.y)
      );
      if (positioned.length === 0) return;

      const { width, height } = dimensions;
      const isNarrow = width < 640;

      // Critical fix: single-node bounding box is tiny, so use a fixed comfortable zoom
      if (positioned.length === 1) {
        const only = positioned[0];
        fg.centerAt(only.x ?? 0, only.y ?? 0, durationMs);
        fg.zoom(isNarrow ? 1.5 : 1.9, durationMs);
        return;
      }

      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;

      for (const n of positioned) {
        const r = getNodeRadius(n as PageNode) + 12;
        const nx = n.x ?? 0;
        const ny = n.y ?? 0;
        if (nx - r < minX) minX = nx - r;
        if (nx + r > maxX) maxX = nx + r;
        if (ny - r < minY) minY = ny - r;
        if (ny + r > maxY) maxY = ny + r;
      }

      const graphW = Math.max(80, maxX - minX);
      const graphH = Math.max(80, maxY - minY);

      // Reserve comfortable margins for top hints/banners and bottom controls
      const padX = isNarrow ? Math.min(48, width * 0.14) : Math.min(110, width * 0.12);
      const padTop = isNarrow ? 72 : 84;
      const padBottom = isNarrow ? 86 : 96;

      const availW = Math.max(120, width - padX * 2);
      const availH = Math.max(120, height - padTop - padBottom);

      const rawScale = Math.min(availW / graphW, availH / graphH);
      const clampedZoom = Math.max(0.45, Math.min(2.4, rawScale));

      // Slight vertical offset so top-most nodes never hide behind top banners/header
      const centerX = (minX + maxX) / 2;
      const verticalBias = ((padBottom - padTop) / 2) / clampedZoom;
      const centerY = (minY + maxY) / 2 + verticalBias;

      fg.centerAt(centerX, centerY, durationMs);
      fg.zoom(clampedZoom, durationMs);
    },
    [graphData.nodes, dimensions]
  );

  // Register PNG canvas exporter for ExportButton
  useEffect(() => {
    if (!onRegisterPngExporter) return;
    const exportPng = (): string | null => {
      const sourceCanvas = containerRef.current?.querySelector("canvas");
      if (!sourceCanvas || sourceCanvas.width === 0 || sourceCanvas.height === 0) {
        return null;
      }
      const out = document.createElement("canvas");
      out.width = sourceCanvas.width;
      out.height = sourceCanvas.height;
      const ctx = out.getContext("2d");
      if (!ctx) return null;

      // Paint dark background + subtle radial ambiance
      ctx.fillStyle = "#0B0F19";
      ctx.fillRect(0, 0, out.width, out.height);
      ctx.drawImage(sourceCanvas, 0, 0);

      // Subtle watermark footer for sharing
      const dpr = Math.max(1, out.width / Math.max(1, dimensions.width));
      const fontSize = Math.round(12 * dpr);
      const pad = Math.round(14 * dpr);
      const label = rootUrl
        ? `Web Archaeologist  |  ${rootUrl}`
        : "Web Archaeologist";
      ctx.font = `600 ${fontSize}px Inter, system-ui, sans-serif`;
      const textW = ctx.measureText(label).width;
      const boxW = textW + pad * 1.4;
      const boxH = fontSize + pad * 0.9;
      const boxX = out.width - boxW - pad;
      const boxY = out.height - boxH - pad;

      ctx.fillStyle = "rgba(17, 24, 39, 0.84)";
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, boxH, Math.round(6 * dpr));
      ctx.fill();
      ctx.strokeStyle = "rgba(51, 65, 85, 0.85)";
      ctx.lineWidth = Math.max(1, dpr);
      ctx.stroke();

      ctx.fillStyle = "#E2E8F0";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(label, boxX + pad * 0.7, boxY + boxH / 2);

      return out.toDataURL("image/png");
    };

    onRegisterPngExporter(exportPng);
    return () => onRegisterPngExporter(null);
  }, [onRegisterPngExporter, dimensions.width, rootUrl]);

  // Adjacency map for O(1) hover/selection highlighting
  const adjacencyMap = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const link of graphData.links) {
      const src = resolveEndpointId(link.source as string | ForcePageNode);
      const tgt = resolveEndpointId(link.target as string | ForcePageNode);
      if (!src || !tgt) continue;
      let srcSet = map.get(src);
      if (!srcSet) {
        srcSet = new Set<string>();
        map.set(src, srcSet);
      }
      srcSet.add(tgt);

      let tgtSet = map.get(tgt);
      if (!tgtSet) {
        tgtSet = new Set<string>();
        map.set(tgt, tgtSet);
      }
      tgtSet.add(src);
    }
    return map;
  }, [graphData.links]);

  const activeFocusId = hoveredNodeId ?? selectedNodeId;

  const isNeighborOfFocus = useCallback(
    (nodeId: string) => {
      if (!activeFocusId) return false;
      if (nodeId === activeFocusId) return true;
      return adjacencyMap.get(activeFocusId)?.has(nodeId) ?? false;
    },
    [activeFocusId, adjacencyMap]
  );

  // Tune d3 forces to keep graph centered and prevent drift when toggling boilerplate edges
  useEffect(() => {
    const fg = fgRef.current;
    if (!fg) return;
    const charge = fg.d3Force("charge") as { strength?: (n: number) => void } | undefined;
    charge?.strength?.(graphData.nodes.length <= 15 ? -150 : -115);
    const linkForce = fg.d3Force("link") as
      | { distance?: (fn: (l: ForcePageLink) => number) => void }
      | undefined;
    linkForce?.distance?.((l) => (l.is_boilerplate ? 76 : 54));
  }, [graphData.nodes.length]);

  // Auto-fit safely after crawl completes
  useEffect(() => {
    if (autoFitNonce === 0 || graphData.nodes.length === 0) return;
    const timer = window.setTimeout(() => {
      safeZoomToFit(500);
    }, 320);
    return () => window.clearTimeout(timer);
  }, [autoFitNonce, graphData.nodes.length, safeZoomToFit]);

  // Auto-fit safely when the very first node arrives (prevents huge circle on 1-node mobile crawls)
  useEffect(() => {
    if (graphData.nodes.length === 1 && !didInitialSingleFitRef.current) {
      didInitialSingleFitRef.current = true;
      const timer = window.setTimeout(() => {
        safeZoomToFit(280);
      }, 140);
      return () => window.clearTimeout(timer);
    }
  }, [graphData.nodes.length, safeZoomToFit]);

  // Re-center safely when toggling shared navigation links so the graph never flies off-screen
  useEffect(() => {
    if (prevHideBoilerplateRef.current === hideBoilerplate) return;
    prevHideBoilerplateRef.current = hideBoilerplate;
    if (graphData.nodes.length === 0) return;
    const timer = window.setTimeout(() => {
      safeZoomToFit(450);
    }, 360);
    return () => window.clearTimeout(timer);
  }, [hideBoilerplate, graphData.nodes.length, safeZoomToFit]);

  // Smooth camera pan & zoom when a node focus is requested externally
  useEffect(() => {
    if (!focusRequest || !fgRef.current) return;
    const target = graphData.nodes.find((n) => n.id === focusRequest.nodeId);
    if (!target || typeof target.x !== "number" || typeof target.y !== "number") return;
    fgRef.current.centerAt(target.x, target.y, 550);
    fgRef.current.zoom(dimensions.width < 640 ? 2.1 : 2.5, 550);
  }, [focusRequest, graphData.nodes, dimensions.width]);

  const handleEngineTick = useCallback(() => {
    const cache = positionCacheRef.current;
    for (const node of graphData.nodes) {
      if (node.id && Number.isFinite(node.x) && Number.isFinite(node.y)) {
        cache.set(String(node.id), {
          x: node.x,
          y: node.y,
          vx: node.vx,
          vy: node.vy,
        });
      }
    }
  }, [graphData.nodes]);

  const handleZoomIn = useCallback(() => {
    const fg = fgRef.current;
    if (!fg) return;
    const current = fg.zoom();
    fg.zoom(Math.min(current * 1.35, MAX_ZOOM), 220);
  }, []);

  const handleZoomOut = useCallback(() => {
    const fg = fgRef.current;
    if (!fg) return;
    const current = fg.zoom();
    fg.zoom(Math.max(current / 1.35, MIN_ZOOM), 220);
  }, []);

  const handleZoomFit = useCallback(() => {
    safeZoomToFit(420);
  }, [safeZoomToFit]);

  const handleRenderFramePre = useCallback(() => {
    placedLabelBoxesRef.current = [];
  }, []);

  const drawNode = useCallback(
    (nodeObj: ForcePageNode, ctx: CanvasRenderingContext2D, globalScale: number) => {
      const node = nodeObj as ForcePageNode & PageNode;
      const x = node.x ?? 0;
      const y = node.y ?? 0;
      const radius = getNodeRadius(node);
      const baseColor = getNodeColor(node);
      const isSelected = node.id === selectedNodeId;
      const isHovered = node.id === hoveredNodeId;
      const isSearchMatch = hasActiveSearch && matchedNodeIds.has(node.id);
      const isRoot = node.depth === 0;

      let alpha = 1;
      if (activeFocusId) {
        alpha = isNeighborOfFocus(node.id) ? 1 : 0.16;
      } else if (hasActiveSearch) {
        alpha = isSearchMatch ? 1 : 0.18;
      }

      ctx.save();
      ctx.globalAlpha = alpha;

      // Subtle glow for root, selected, hovered, or search match
      if (isSelected || isHovered || isSearchMatch || isRoot) {
        ctx.beginPath();
        ctx.arc(x, y, radius + (isSelected || isHovered ? 5 : 4), 0, 2 * Math.PI);
        ctx.fillStyle = isSearchMatch
          ? "rgba(16, 185, 129, 0.25)"
          : isSelected || isHovered
            ? "rgba(248, 250, 252, 0.22)"
            : "rgba(245, 158, 11, 0.24)";
        ctx.fill();
      }

      // Main circle
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, 2 * Math.PI);
      ctx.fillStyle = baseColor;
      ctx.fill();

      // Double gold halo ring on root node so starting page is always unmistakable
      if (isRoot) {
        ctx.beginPath();
        ctx.arc(x, y, radius + 2.6, 0, 2 * Math.PI);
        ctx.lineWidth = Math.max(1.1, 1.6 / globalScale);
        ctx.strokeStyle = "rgba(251, 191, 36, 0.85)";
        ctx.stroke();
      }

      // Selection / hover / search border
      if (isSelected || isHovered || isSearchMatch) {
        ctx.lineWidth = Math.max(1.2, 2 / globalScale);
        ctx.strokeStyle = isSearchMatch ? "#34D399" : "#F8FAFC";
        ctx.stroke();
      } else {
        ctx.lineWidth = Math.max(0.5, 0.8 / globalScale);
        ctx.strokeStyle = "rgba(15, 23, 42, 0.85)";
        ctx.stroke();
      }

      // Dashed ring for redirect nodes
      if (node.is_redirect && !node.is_broken) {
        ctx.beginPath();
        ctx.setLineDash([2 / globalScale, 2 / globalScale]);
        ctx.arc(x, y, radius + 2.4, 0, 2 * Math.PI);
        ctx.lineWidth = Math.max(0.8, 1.1 / globalScale);
        ctx.strokeStyle = "#FBBF24";
        ctx.stroke();
        ctx.setLineDash([]);
      }

      const isPriorityLabel = isSelected || isHovered || isSearchMatch || isRoot;
      const shouldConsiderLabel =
        isPriorityLabel ||
        (globalScale >= 1.25 && alpha > 0.5) ||
        (node.in_degree >= 5 && globalScale >= 0.85 && alpha > 0.5);

      if (shouldConsiderLabel) {
        const label = truncateLabel(node.path === "/" && node.title ? node.title : node.path);
        const fontSize = Math.max(9, Math.min(12.5, 11.5 / Math.sqrt(globalScale)));
        ctx.font = `${isSelected || isHovered || isRoot ? "600 " : "500 "}${fontSize}px Inter, system-ui, sans-serif`;
        const textWidth = ctx.measureText(label).width;
        const padX = 4.5 / Math.sqrt(globalScale);
        const padY = 2.2 / Math.sqrt(globalScale);
        const boxW = textWidth + padX * 2;
        const boxH = fontSize + padY * 2;
        const boxX = x - boxW / 2;
        const boxY = y + radius + (isRoot ? 5 : 3) / Math.sqrt(globalScale);

        const candidateBox: RectBox = {
          x1: boxX,
          y1: boxY,
          x2: boxX + boxW,
          y2: boxY + boxH,
        };

        // Collision avoidance for non-priority labels to prevent messy text overlap
        const collides =
          !isPriorityLabel &&
          placedLabelBoxesRef.current.some((existing) =>
            boxesOverlap(existing, candidateBox, 2 / Math.sqrt(globalScale))
          );

        if (!collides) {
          placedLabelBoxesRef.current.push(candidateBox);

          ctx.fillStyle = "rgba(11, 15, 25, 0.88)";
          ctx.beginPath();
          ctx.roundRect(boxX, boxY, boxW, boxH, 3);
          ctx.fill();

          ctx.strokeStyle =
            isSelected || isHovered
              ? "rgba(248, 250, 252, 0.5)"
              : isSearchMatch
                ? "rgba(52, 211, 153, 0.6)"
                : isRoot
                  ? "rgba(245, 158, 11, 0.6)"
                  : "rgba(51, 65, 85, 0.65)";
          ctx.lineWidth = Math.max(0.5, 0.8 / globalScale);
          ctx.stroke();

          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = isRoot ? "#FDE68A" : "#F1F5F9";
          ctx.fillText(label, x, boxY + boxH / 2);
        }
      }

      ctx.restore();
    },
    [
      activeFocusId,
      hasActiveSearch,
      hoveredNodeId,
      isNeighborOfFocus,
      matchedNodeIds,
      selectedNodeId,
    ]
  );

  const drawPointerArea = useCallback(
    (nodeObj: ForcePageNode, color: string, ctx: CanvasRenderingContext2D) => {
      const node = nodeObj as ForcePageNode & PageNode;
      const radius = getNodeRadius(node) + 7;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(node.x ?? 0, node.y ?? 0, radius, 0, 2 * Math.PI);
      ctx.fill();
    },
    []
  );

  const getLinkColor = useCallback(
    (linkObj: ForcePageLink) => {
      const src = resolveEndpointId(linkObj.source as string | ForcePageNode);
      const tgt = resolveEndpointId(linkObj.target as string | ForcePageNode);

      if (activeFocusId) {
        if (src === activeFocusId) return "rgba(56, 189, 248, 0.88)";
        if (tgt === activeFocusId) return "rgba(245, 158, 11, 0.88)";
        return "rgba(148, 163, 184, 0.04)";
      }

      if (hasActiveSearch) {
        if (matchedNodeIds.has(src) || matchedNodeIds.has(tgt)) {
          return "rgba(52, 211, 153, 0.45)";
        }
        return "rgba(148, 163, 184, 0.05)";
      }

      if (linkObj.is_boilerplate) {
        return "rgba(148, 163, 184, 0.14)";
      }
      return "rgba(148, 163, 184, 0.28)";
    },
    [activeFocusId, hasActiveSearch, matchedNodeIds]
  );

  const getLinkWidth = useCallback(
    (linkObj: ForcePageLink) => {
      if (!activeFocusId) return linkObj.is_boilerplate ? 0.6 : 1.0;
      const src = resolveEndpointId(linkObj.source as string | ForcePageNode);
      const tgt = resolveEndpointId(linkObj.target as string | ForcePageNode);
      if (src === activeFocusId || tgt === activeFocusId) return 2.1;
      return 0.5;
    },
    [activeFocusId]
  );

  const getArrowLength = useCallback(
    (linkObj: ForcePageLink) => {
      if (!activeFocusId) return 3.6;
      const src = resolveEndpointId(linkObj.source as string | ForcePageNode);
      const tgt = resolveEndpointId(linkObj.target as string | ForcePageNode);
      return src === activeFocusId || tgt === activeFocusId ? 5.5 : 0;
    },
    [activeFocusId]
  );

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full touch-none overflow-hidden archaeologist-grid-bg"
    >
      <ForceGraph2D
        ref={fgRef}
        width={dimensions.width}
        height={dimensions.height}
        graphData={graphData}
        backgroundColor="rgba(0,0,0,0)"
        minZoom={MIN_ZOOM}
        maxZoom={MAX_ZOOM}
        nodeId="id"
        onRenderFramePre={handleRenderFramePre}
        nodeCanvasObject={drawNode}
        nodePointerAreaPaint={drawPointerArea}
        linkColor={getLinkColor}
        linkWidth={getLinkWidth}
        linkDirectionalArrowLength={getArrowLength}
        linkDirectionalArrowRelPos={1}
        linkDirectionalArrowColor={getLinkColor}
        linkCurvature={0.08}
        d3AlphaDecay={0.035}
        d3VelocityDecay={0.38}
        cooldownTicks={130}
        onEngineTick={handleEngineTick}
        onNodeHover={(node) => {
          const id = node ? String((node as ForcePageNode).id) : null;
          setHoveredNodeId(id);
          if (containerRef.current) {
            containerRef.current.style.cursor = id ? "pointer" : "grab";
          }
        }}
        onNodeClick={(node) => {
          onSelectNode(node as ForcePageNode & PageNode);
        }}
        onBackgroundClick={() => {
          onSelectNode(null);
        }}
        enableNodeDrag={true}
        enableZoomInteraction={true}
        enablePanInteraction={true}
      />

      {/* Canvas zoom controls */}
      {nodes.length > 0 && (
        <div
          className={`pointer-events-auto absolute right-3 top-3 z-10 flex flex-col gap-1 rounded-xl border border-slate-800/90 bg-[#111827]/88 p-1.5 shadow-xl backdrop-blur-md transition-[right] duration-200 md:bottom-5 md:top-auto ${
            selectedNodeId ? "md:right-[380px]" : "md:right-5"
          }`}
        >
          <button
            type="button"
            onClick={handleZoomIn}
            title="ズームイン"
            aria-label="ズームイン"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-300 transition hover:bg-slate-800 hover:text-white active:bg-slate-700 md:h-8 md:w-8"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleZoomOut}
            title="ズームアウト"
            aria-label="ズームアウト"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-300 transition hover:bg-slate-800 hover:text-white active:bg-slate-700 md:h-8 md:w-8"
          >
            <Minus className="h-4 w-4" />
          </button>
          <div className="mx-1 h-px bg-slate-800" />
          <button
            type="button"
            onClick={handleZoomFit}
            title="全体を表示"
            aria-label="全体を表示"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-300 transition hover:bg-slate-800 hover:text-white active:bg-slate-700 md:h-8 md:w-8"
          >
            <Maximize2 className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
