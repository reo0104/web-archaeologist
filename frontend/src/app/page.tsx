"use client";

import { useCallback, useMemo, useState } from "react";
import { AlertCircle, Compass, Sparkles } from "lucide-react";
import ControlPanel from "@/components/ControlPanel";
import GraphCanvas, { type GraphFocusRequest } from "@/components/GraphCanvas";
import HeaderBar from "@/components/HeaderBar";
import NodeDetailPanel from "@/components/NodeDetailPanel";
import SiteAnalyticsModal from "@/components/SiteAnalyticsModal";
import { useCrawlStream } from "@/hooks/useCrawlStream";
import type { PageNode, StatusFilter } from "@/types/graph";

const SAMPLE_URLS = [
  { label: "Python Docs", url: "https://docs.python.org/3/" },
  { label: "FastAPI Docs", url: "https://fastapi.tiangolo.com/" },
  { label: "MDN Web Docs", url: "https://developer.mozilla.org/en-US/docs/Web/HTML" },
];

function normalizeInputUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export default function HomePage() {
  const [urlInput, setUrlInput] = useState("https://");
  const [maxPages, setMaxPages] = useState<number>(50);
  const [maxDepth, setMaxDepth] = useState<number>(3);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<GraphFocusRequest | null>(null);
  const [analyticsOpen, setAnalyticsOpen] = useState(false);

  // Exploration controls
  const [searchQuery, setSearchQuery] = useState("");
  const [hideBoilerplate, setHideBoilerplate] = useState(true);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [depthFilter, setDepthFilter] = useState<number | null>(null);

  const {
    status,
    nodes,
    edges,
    summary,
    progress,
    error,
    crawlResult,
    startCrawl,
    stopCrawl,
  } = useCrawlStream();

  const nodesById = useMemo(() => {
    const map = new Map<string, PageNode>();
    for (const n of nodes) {
      map.set(n.id, n);
    }
    return map;
  }, [nodes]);

  const boilerplateEdgeCount = useMemo(
    () => edges.reduce((acc, e) => acc + (e.is_boilerplate ? 1 : 0), 0),
    [edges]
  );

  // Apply status & depth filters to visible nodes
  const visibleNodes = useMemo(() => {
    return nodes.filter((node) => {
      if (statusFilter === "healthy") {
        if (node.is_broken || node.is_redirect) return false;
      } else if (statusFilter === "broken") {
        if (!node.is_broken) return false;
      } else if (statusFilter === "redirect") {
        if (!node.is_redirect) return false;
      }

      if (depthFilter !== null) {
        if (depthFilter === 3) {
          if (node.depth < 3) return false;
        } else if (node.depth !== depthFilter) {
          return false;
        }
      }

      return true;
    });
  }, [nodes, statusFilter, depthFilter]);

  const trimmedSearch = searchQuery.trim().toLowerCase();
  const hasActiveSearch = trimmedSearch.length > 0;

  const matchedNodes = useMemo(() => {
    if (!hasActiveSearch) return [];
    return visibleNodes.filter(
      (n) =>
        n.url.toLowerCase().includes(trimmedSearch) ||
        n.path.toLowerCase().includes(trimmedSearch) ||
        n.title.toLowerCase().includes(trimmedSearch)
    );
  }, [visibleNodes, hasActiveSearch, trimmedSearch]);

  const matchedNodeIds = useMemo(
    () => new Set(matchedNodes.map((n) => n.id)),
    [matchedNodes]
  );

  const selectedNode = useMemo(
    () => (selectedNodeId ? nodesById.get(selectedNodeId) ?? null : null),
    [selectedNodeId, nodesById]
  );

  const handleStartCrawl = useCallback(
    async (overrideUrl?: string) => {
      const normalized = normalizeInputUrl(overrideUrl ?? urlInput);
      if (!normalized) return;
      if (overrideUrl) {
        setUrlInput(overrideUrl);
      } else if (normalized !== urlInput) {
        setUrlInput(normalized);
      }
      setSelectedNodeId(null);
      setFocusRequest(null);
      setAnalyticsOpen(false);
      setSearchQuery("");
      setStatusFilter("all");
      setDepthFilter(null);

      await startCrawl({
        url: normalized,
        max_pages: maxPages,
        max_depth: maxDepth,
      });
    },
    [urlInput, maxPages, maxDepth, startCrawl]
  );

  const handleSelectNode = useCallback((node: PageNode | null) => {
    setSelectedNodeId(node ? node.id : null);
  }, []);

  const handleFocusAndSelectNode = useCallback(
    (nodeId: string) => {
      // If the target node is currently filtered out, reset filters so camera can reach it
      const isVisible = visibleNodes.some((n) => n.id === nodeId);
      if (!isVisible && nodesById.has(nodeId)) {
        setStatusFilter("all");
        setDepthFilter(null);
      }
      setSelectedNodeId(nodeId);
      setFocusRequest({ nodeId, nonce: Date.now() });
    },
    [visibleNodes, nodesById]
  );

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#0B0F19]">
      <HeaderBar
        urlInput={urlInput}
        onUrlInputChange={setUrlInput}
        maxPages={maxPages}
        onMaxPagesChange={setMaxPages}
        maxDepth={maxDepth}
        onMaxDepthChange={setMaxDepth}
        status={status}
        progress={progress}
        summary={summary}
        crawlResult={crawlResult}
        onStartCrawl={() => void handleStartCrawl()}
        onStopCrawl={stopCrawl}
        onOpenAnalytics={() => setAnalyticsOpen(true)}
      />

      <main className="relative flex-1 overflow-hidden">
        {/* Error toast */}
        {error && (
          <div className="pointer-events-auto absolute left-1/2 top-4 z-30 flex max-w-lg -translate-x-1/2 items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-950/90 px-4 py-2.5 text-xs text-rose-200 shadow-2xl backdrop-blur-md">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
            <span className="break-words">{error}</span>
          </div>
        )}

        {/* Fullscreen interactive graph canvas */}
        <GraphCanvas
          nodes={visibleNodes}
          edges={edges}
          hideBoilerplate={hideBoilerplate}
          selectedNodeId={selectedNodeId}
          matchedNodeIds={matchedNodeIds}
          hasActiveSearch={hasActiveSearch}
          focusRequest={focusRequest}
          onSelectNode={handleSelectNode}
        />

        {/* Idle welcome overlay */}
        {status === "idle" && nodes.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
            <div className="pointer-events-auto max-w-lg rounded-2xl border border-[#1F2937] bg-[#111827]/80 px-8 py-7 text-center shadow-2xl backdrop-blur-md">
              <div className="mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/30">
                <Compass className="h-6 w-6" />
              </div>
              <h1 className="text-lg font-semibold tracking-tight text-slate-100">
                Webを読むのではなく、構造そのものを発掘する
              </h1>
              <p className="mt-2 text-xs leading-relaxed text-slate-400">
                URLを入力して「発掘開始」をクリックすると、内部ページを非同期クロールし、リンク関係・階層構造・見出しツリー・リンク切れをリアルタイムにネットワークグラフとして可視化します。
              </p>

              <div className="mt-5 border-t border-slate-800/80 pt-4">
                <div className="mb-2 flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
                  <Sparkles className="h-3 w-3 text-amber-400" />
                  <span>サンプルサイトで試す</span>
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  {SAMPLE_URLS.map((sample) => (
                    <button
                      key={sample.url}
                      type="button"
                      onClick={() => void handleStartCrawl(sample.url)}
                      className="rounded-lg border border-slate-700/80 bg-slate-900/90 px-3 py-1.5 text-xs text-slate-200 transition hover:border-amber-400/60 hover:bg-slate-800 hover:text-amber-300"
                    >
                      {sample.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Bottom-left floating control panel */}
        {nodes.length > 0 && (
          <ControlPanel
            searchQuery={searchQuery}
            onSearchQueryChange={setSearchQuery}
            matchedNodes={matchedNodes}
            onFocusNode={handleFocusAndSelectNode}
            hideBoilerplate={hideBoilerplate}
            onToggleHideBoilerplate={() => setHideBoilerplate((prev) => !prev)}
            boilerplateEdgeCount={boilerplateEdgeCount}
            statusFilter={statusFilter}
            onStatusFilterChange={setStatusFilter}
            depthFilter={depthFilter}
            onDepthFilterChange={setDepthFilter}
            totalNodeCount={nodes.length}
            visibleNodeCount={visibleNodes.length}
          />
        )}

        {/* Right slide-over detail panel */}
        <NodeDetailPanel
          node={selectedNode}
          allNodesById={nodesById}
          edges={edges}
          onClose={() => setSelectedNodeId(null)}
          onNavigateToNode={handleFocusAndSelectNode}
        />

        {/* Site Analytics Modal */}
        <SiteAnalyticsModal
          open={analyticsOpen}
          onClose={() => setAnalyticsOpen(false)}
          summary={summary}
          nodesById={nodesById}
          onSelectAndFocusNode={handleFocusAndSelectNode}
        />
      </main>
    </div>
  );
}
