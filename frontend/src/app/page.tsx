"use client";

import { useCallback, useMemo, useState } from "react";
import { AlertCircle, Compass, HelpCircle, Info, Sparkles, X } from "lucide-react";
import ControlPanel from "@/components/ControlPanel";
import GraphCanvas, { type GraphFocusRequest } from "@/components/GraphCanvas";
import HeaderBar from "@/components/HeaderBar";
import HelpModal from "@/components/HelpModal";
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
  const [helpOpen, setHelpOpen] = useState(false);
  const [showGraphHint, setShowGraphHint] = useState(true);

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

  const handleFocusOnly = useCallback(
    (nodeId: string) => {
      const isVisible = visibleNodes.some((n) => n.id === nodeId);
      if (!isVisible && nodesById.has(nodeId)) {
        setStatusFilter("all");
        setDepthFilter(null);
      }
      setFocusRequest({ nodeId, nonce: Date.now() });
    },
    [visibleNodes, nodesById]
  );

  const handleFocusAndSelectNode = useCallback(
    (nodeId: string) => {
      handleFocusOnly(nodeId);
      setSelectedNodeId(nodeId);
    },
    [handleFocusOnly]
  );

  return (
    <div className="flex h-[100dvh] w-screen flex-col overflow-hidden bg-[#0B0F19]">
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
        onOpenHelp={() => setHelpOpen(true)}
      />

      <main className="relative flex-1 overflow-hidden">
        {/* Error toast */}
        {error && (
          <div className="pointer-events-auto absolute left-3 right-3 top-3 z-30 mx-auto flex max-w-lg items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-950/92 px-3.5 py-2.5 text-xs text-rose-200 shadow-2xl backdrop-blur-md sm:left-1/2 sm:right-auto sm:-translate-x-1/2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
            <span className="break-words">{error}</span>
          </div>
        )}

        {/* Quick first-time graph hint pill */}
        {nodes.length > 0 && showGraphHint && !error && (
          <div className="pointer-events-auto absolute left-3 right-16 top-3 z-10 flex max-w-md items-center gap-2 rounded-full border border-slate-700/80 bg-[#111827]/88 px-3 py-1.5 text-[11px] text-slate-300 shadow-lg backdrop-blur-md md:left-1/2 md:right-auto md:-translate-x-1/2">
            <Info className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
            <span className="truncate">
              ノードをタップで詳細表示・ドラッグで移動・ピンチ/ホイールで拡大
            </span>
            <button
              type="button"
              onClick={() => setShowGraphHint(false)}
              aria-label="操作ヒントを閉じる"
              className="ml-auto shrink-0 rounded-full p-0.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-3 w-3" />
            </button>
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
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-y-auto p-4">
            <div className="pointer-events-auto max-h-full w-full max-w-lg overflow-y-auto rounded-2xl border border-[#1F2937] bg-[#111827]/85 px-5 py-6 text-center shadow-2xl backdrop-blur-md sm:px-8 sm:py-7">
              <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/30 sm:h-12 sm:w-12">
                <Compass className="h-5 w-5 sm:h-6 sm:w-6" />
              </div>
              <h1 className="text-base font-semibold tracking-tight text-slate-100 sm:text-lg">
                Webを読むのではなく、構造そのものを発掘する
              </h1>
              <p className="mt-2 text-xs leading-relaxed text-slate-400">
                URLを入力して「発掘」を押すと、内部ページを非同期クロールし、リンク関係・階層構造・見出しツリー・リンク切れをネットワークグラフとして可視化します。
              </p>

              {/* Quick 3-point summary for first-time visitors */}
              <div className="mt-4 grid grid-cols-3 gap-2 text-left text-[10px] sm:text-[11px]">
                <div className="rounded-xl border border-slate-800/90 bg-slate-950/60 p-2.5">
                  <div className="font-semibold text-amber-300">1. リアルタイム描画</div>
                  <div className="mt-0.5 text-slate-400">発掘したページが即座に繋がる</div>
                </div>
                <div className="rounded-xl border border-slate-800/90 bg-slate-950/60 p-2.5">
                  <div className="font-semibold text-cyan-300">2. 共通ナビ除外</div>
                  <div className="mt-0.5 text-slate-400">ヘッダー等の毛玉化を自動解消</div>
                </div>
                <div className="rounded-xl border border-slate-800/90 bg-slate-950/60 p-2.5">
                  <div className="font-semibold text-indigo-300">3. 構造レポート</div>
                  <div className="mt-0.5 text-slate-400">リンク切れ・孤立・重複を一括確認</div>
                </div>
              </div>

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
                      className="rounded-lg border border-slate-700/80 bg-slate-900/90 px-3 py-2 text-xs text-slate-200 transition hover:border-amber-400/60 hover:bg-slate-800 hover:text-amber-300 sm:py-1.5"
                    >
                      {sample.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-4">
                <button
                  type="button"
                  onClick={() => setHelpOpen(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400 transition hover:text-amber-300"
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                  詳しい使い方・操作ガイドを見る
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Bottom-left floating control panel (collapsible pill on mobile) */}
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

        {/* Right slide-over (desktop) / Bottom sheet (mobile) detail panel */}
        <NodeDetailPanel
          node={selectedNode}
          allNodesById={nodesById}
          edges={edges}
          onClose={() => setSelectedNodeId(null)}
          onNavigateToNode={handleFocusAndSelectNode}
          onFocusNodeOnly={handleFocusOnly}
        />

        {/* Site Analytics Modal */}
        <SiteAnalyticsModal
          open={analyticsOpen}
          onClose={() => setAnalyticsOpen(false)}
          summary={summary}
          nodesById={nodesById}
          onSelectAndFocusNode={handleFocusAndSelectNode}
        />

        {/* Usage & Controls Help Modal */}
        <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
      </main>
    </div>
  );
}
