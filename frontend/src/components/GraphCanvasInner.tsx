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
  hideBoilerplate: boolean;
  selectedNodeId: string | null;
  matchedNodeIds: Set<string>;
  hasActiveSearch: boolean;
  focusRequest: GraphFocusRequest | null;
  onSelectNode: (node: PageNode | null) => void;
}

type ForcePageNode = NodeObject<PageNode>;
type ForcePageLink = LinkObject<PageNode, { is_boilerplate: boolean }>;

export function getNodeColor(node: PageNode): string {
  if (node.is_broken) return "#EF4444";
  if (node.depth === 0) return "#F59E0B";
  if (node.depth === 1) return "#06B6D4";
  if (node.depth === 2) return "#6366F1";
  return "#A855F7";
}

export function getNodeRadius(node: PageNode): number {
  return Math.min(14, 4 + Math.sqrt(Math.max(0, node.in_degree)) * 2);
}

function resolveEndpointId(endpoint: string | number | ForcePageNode | undefined): string {
  if (!endpoint) return "";
  if (typeof endpoint === "string") return endpoint;
  if (typeof endpoint === "number") return String(endpoint);
  return String(endpoint.id ?? "");
}

function truncateLabel(text: string, maxLen = 28): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1)}…`;
}

export default function GraphCanvasInner({
  nodes,
  edges,
  hideBoilerplate,
  selectedNodeId,
  matchedNodeIds,
  hasActiveSearch,
  focusRequest,
  onSelectNode,
}: GraphCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fgRef = useRef<ForceGraphMethods<ForcePageNode, ForcePageLink> | undefined>(
    undefined
  );
  const positionCacheRef = useRef<
    Map<string, { x?: number; y?: number; vx?: number; vy?: number }>
  >(new Map());

  const [dimensions, setDimensions] = useState<{ width: number; height: number }>({
    width: 1200,
    height: 800,
  });
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);

  // Track container dimensions smoothly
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

  // Build stable graphData while preserving existing node simulation coordinates
  const graphData = useMemo(() => {
    const visibleNodeIds = new Set(nodes.map((n) => n.id));
    const cache = positionCacheRef.current;

    const graphNodes: ForcePageNode[] = nodes.map((node) => {
      const cached = cache.get(node.id);
      if (cached) {
        return {
          ...node,
          x: cached.x,
          y: cached.y,
          vx: cached.vx,
          vy: cached.vy,
        };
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

  // Precompute adjacency map for O(1) hover/selection highlighting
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

  // Tune force layout spacing once graph instance mounts
  useEffect(() => {
    const fg = fgRef.current;
    if (!fg) return;
    const charge = fg.d3Force("charge") as { strength?: (n: number) => void } | undefined;
    charge?.strength?.(-160);
    const linkForce = fg.d3Force("link") as
      | { distance?: (fn: (l: ForcePageLink) => number) => void }
      | undefined;
    linkForce?.distance?.((l) => (l.is_boilerplate ? 85 : 58));
  }, [graphData.nodes.length]);

  // Smooth camera pan & zoom when a node focus is requested externally
  useEffect(() => {
    if (!focusRequest || !fgRef.current) return;
    const target = graphData.nodes.find((n) => n.id === focusRequest.nodeId);
    if (!target || typeof target.x !== "number" || typeof target.y !== "number") return;
    fgRef.current.centerAt(target.x, target.y, 600);
    fgRef.current.zoom(2.6, 600);
  }, [focusRequest, graphData.nodes]);

  const handleEngineTick = useCallback(() => {
    const cache = positionCacheRef.current;
    for (const node of graphData.nodes) {
      if (node.id) {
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
    fg.zoom(Math.min(current * 1.4, 12), 250);
  }, []);

  const handleZoomOut = useCallback(() => {
    const fg = fgRef.current;
    if (!fg) return;
    const current = fg.zoom();
    fg.zoom(Math.max(current / 1.4, 0.25), 250);
  }, []);

  const handleZoomFit = useCallback(() => {
    fgRef.current?.zoomToFit(450, 72);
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

      let alpha = 1;
      if (activeFocusId) {
        alpha = isNeighborOfFocus(node.id) ? 1 : 0.16;
      } else if (hasActiveSearch) {
        alpha = isSearchMatch ? 1 : 0.18;
      }

      ctx.save();
      ctx.globalAlpha = alpha;

      // Subtle glow for root, selected, hovered, or search match
      if (isSelected || isHovered || isSearchMatch || node.depth === 0) {
        ctx.beginPath();
        ctx.arc(x, y, radius + (isSelected || isHovered ? 5 : 3.5), 0, 2 * Math.PI);
        ctx.fillStyle = isSearchMatch
          ? "rgba(16, 185, 129, 0.25)"
          : isSelected || isHovered
            ? "rgba(248, 250, 252, 0.22)"
            : "rgba(245, 158, 11, 0.22)";
        ctx.fill();
      }

      // Main node circle
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, 2 * Math.PI);
      ctx.fillStyle = baseColor;
      ctx.fill();

      // Node border
      if (isSelected || isHovered || isSearchMatch) {
        ctx.lineWidth = Math.max(1.2, 2 / globalScale);
        ctx.strokeStyle = isSearchMatch ? "#34D399" : "#F8FAFC";
        ctx.stroke();
      } else {
        ctx.lineWidth = Math.max(0.5, 0.8 / globalScale);
        ctx.strokeStyle = "rgba(15, 23, 42, 0.85)";
        ctx.stroke();
      }

      // Redirect indicator ring (dashed amber/cyan cue)
      if (node.is_redirect && !node.is_broken) {
        ctx.beginPath();
        ctx.setLineDash([2 / globalScale, 2 / globalScale]);
        ctx.arc(x, y, radius + 2.2, 0, 2 * Math.PI);
        ctx.lineWidth = Math.max(0.8, 1.1 / globalScale);
        ctx.strokeStyle = "#FBBF24";
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Label rendering: always show for root, selected, hovered, search matches, or when zoomed in
      const showLabel =
        isSelected ||
        isHovered ||
        isSearchMatch ||
        node.depth === 0 ||
        (globalScale >= 1.55 && alpha > 0.5) ||
        (node.in_degree >= 6 && globalScale >= 1.0 && alpha > 0.5);

      if (showLabel) {
        const label = truncateLabel(node.path === "/" && node.title ? node.title : node.path);
        const fontSize = Math.max(9, Math.min(13, 12 / Math.sqrt(globalScale)));
        ctx.font = `${isSelected || isHovered ? "600 " : "500 "}${fontSize}px Inter, system-ui, sans-serif`;
        const textWidth = ctx.measureText(label).width;
        const padX = 4.5 / Math.sqrt(globalScale);
        const padY = 2.2 / Math.sqrt(globalScale);
        const boxW = textWidth + padX * 2;
        const boxH = fontSize + padY * 2;
        const boxX = x - boxW / 2;
        const boxY = y + radius + 3 / Math.sqrt(globalScale);

        ctx.fillStyle = "rgba(11, 15, 25, 0.86)";
        ctx.beginPath();
        ctx.roundRect(boxX, boxY, boxW, boxH, 3);
        ctx.fill();

        ctx.strokeStyle =
          isSelected || isHovered
            ? "rgba(248, 250, 252, 0.45)"
            : isSearchMatch
              ? "rgba(52, 211, 153, 0.55)"
              : "rgba(51, 65, 85, 0.65)";
        ctx.lineWidth = Math.max(0.5, 0.8 / globalScale);
        ctx.stroke();

        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#F1F5F9";
        ctx.fillText(label, x, boxY + boxH / 2);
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
      // Generous hit area improves tap accuracy on mobile touchscreens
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
        nodeId="id"
        nodeCanvasObject={drawNode}
        nodePointerAreaPaint={drawPointerArea}
        linkColor={getLinkColor}
        linkWidth={getLinkWidth}
        linkDirectionalArrowLength={getArrowLength}
        linkDirectionalArrowRelPos={1}
        linkDirectionalArrowColor={getLinkColor}
        linkCurvature={0.08}
        d3AlphaDecay={0.03}
        d3VelocityDecay={0.32}
        cooldownTicks={140}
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

      {/* Canvas zoom controls: top-right on mobile (avoids bottom sheets/pills), bottom-right on desktop */}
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
