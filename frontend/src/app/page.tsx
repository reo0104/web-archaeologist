"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Compass,
  HelpCircle,
  Info,
  Loader2,
  Sparkles,
  X,
} from "lucide-react";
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

const ALLOWED_PAGE_OPTIONS = new Set([30, 50, 100]);
const ALLOWED_DEPTH_OPTIONS = new Set([2, 3, 4]);

function normalizeInputUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  // Preserve explicit invalid schemes (e.g., ftp://, file://) so backend can explain clearly
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export default function HomePage() {
  const [urlInput, setUrlInput] = useState("https://");
  const [maxPages, setMaxPages] = useState<number>(50);
  const [maxDepth, setMaxDepth] = useState<number>(3);
  const [excludeLocalePaths, setExcludeLocalePaths] = useState<boolean>(true);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<GraphFocusRequest | null>(null);
  const [analyticsOpen, setAnalyticsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [showGraphHint, setShowGraphHint] = useState(true);
  const [dismissedNoticeNonce, setDismissedNoticeNonce] = useState<number>(-1);

  const [searchQuery, setSearchQuery] = useState("");
  const [hideBoilerplate, setHideBoilerplate] = useState(true);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [depthFilter, setDepthFilter] = useState<number | null>(null);

  const pngExporterRef = useRef<(() => string | null) | null>(null);
  const didAutoCrawlFromQueryRef = useRef(false);

  const {
    status,
    rootUrl,
    nodes,
    edges,
    summary,
    progress,
    error,
    crawlResult,
    completionNonce,
    startCrawl,
    stopCrawl,
    dismissError,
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

  const syncShareQuery = useCallback(
    (targetUrl: string, pages: number, depth: number, excludeLocale: boolean) => {
      if (typeof window === "undefined") return;
      const params = new URLSearchParams();
      params.set("url", targetUrl);
      params.set("pages", String(pages));
      params.set("depth", String(depth));
      params.set("excludeLocale", excludeLocale ? "1" : "0");
      const nextRelative = `${window.location.pathname}?${params.toString()}`;
      window.history.replaceState(null, "", nextRelative);
    },
    []
  );

  const handleStartCrawl = useCallback(
    async (
      overrideUrl?: string,
      overrideOptions?: { pages?: number; depth?: number; excludeLocale?: boolean }
    ) => {
      const normalized = normalizeInputUrl(overrideUrl ?? urlInput);
      if (!normalized) return;

      const effectivePages = overrideOptions?.pages ?? maxPages;
      const effectiveDepth = overrideOptions?.depth ?? maxDepth;
      const effectiveExcludeLocale =
        overrideOptions?.excludeLocale ?? excludeLocalePaths;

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

      syncShareQuery(
        normalized,
        effectivePages,
        effectiveDepth,
        effectiveExcludeLocale
      );

      await startCrawl({
        url: normalized,
        max_pages: effectivePages,
        max_depth: effectiveDepth,
        exclude_locale_paths: effectiveExcludeLocale,
      });
    },
    [urlInput, maxPages, maxDepth, excludeLocalePaths, startCrawl, syncShareQuery]
  );

  // Support shareable links: ?url=...&pages=30&depth=2&excludeLocale=1
  useEffect(() => {
    if (didAutoCrawlFromQueryRef.current || typeof window === "undefined") return;
    didAutoCrawlFromQueryRef.current = true;

    const params = new URLSearchParams(window.location.search);
    const queryUrl = params.get("url")?.trim();
    if (!queryUrl) return;

    const pagesParam = Number(params.get("pages"));
    const depthParam = Number(params.get("depth"));
    const localeParam = params.get("excludeLocale");

    const parsedPages = ALLOWED_PAGE_OPTIONS.has(pagesParam) ? pagesParam : 50;
    const parsedDepth = ALLOWED_DEPTH_OPTIONS.has(depthParam) ? depthParam : 3;
    const parsedLocale = localeParam === null ? true : localeParam !== "0";

    setUrlInput(queryUrl);
    setMaxPages(parsedPages);
    setMaxDepth(parsedDepth);
    setExcludeLocalePaths(parsedLocale);

    void handleStartCrawl(queryUrl, {
      pages: parsedPages,
      depth: parsedDepth,
      excludeLocale: parsedLocale,
    });
  }, [handleStartCrawl]);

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

  const handleRegisterPngExporter = useCallback(
    (fn: (() => string | null) | null) => {
      pngExporterRef.current = fn;
    },
    []
  );

  const handleExportPng = useCallback(() => {
    return pngExporterRef.current ? pngExporterRef.current() : null;
  }, []);

  const handleCopyShareUrl = useCallback(async () => {
    if (typeof window === "undefined") return false;
    const targetUrl = rootUrl ?? normalizeInputUrl(urlInput);
    if (!targetUrl) return false;
    syncShareQuery(targetUrl, maxPages, maxDepth, excludeLocalePaths);
    try {
      await navigator.clipboard.writeText(window.location.href);
      return true;
    } catch {
      return false;
    }
  }, [rootUrl, urlInput, maxPages, maxDepth, excludeLocalePaths, syncShareQuery]);

  // Build explicit stop / truncation notice so users never wonder why crawl ended
  const crawlNotice = useMemo(() => {
    if (!summary || status === "crawling") return null;
    if (dismissedNoticeNonce === completionNonce) return null;

    const parts: string[] = [];
    let severity: "warn" | "info" = "info";

    if (summary.stop_reason === "max_pages_reached") {
      severity = "warn";
      parts.push(
        `上限 ${summary.total_pages}/${maxPages} ページ到達のため打ち切りました（未探索の内部リンク ${summary.unvisited_queue_count} 件あり）`
      );
    } else if (summary.stop_reason === "timeout") {
      severity = "warn";
      parts.push(
        `全体タイムアウト（45秒）に達したため取得済み ${summary.total_pages} ページで完了しました（未探索 ${summary.unvisited_queue_count} 件）`
      );
    } else if (summary.stop_reason === "stopped") {
      parts.push(`手動停止しました（取得済み ${summary.total_pages} ページを表示中）`);
    } else if (summary.total_pages === 1 && summary.skipped_external_link_count > 0) {
      severity = "warn";
      parts.push(
        `同一ドメインの内部ページは 1 件のみでした（別ドメイン・サブドメインの外部リンク ${summary.skipped_external_link_count} 件は対象外）`
      );
    }

    if (
      summary.skipped_external_link_count > 0 &&
      !(summary.total_pages === 1 && summary.stop_reason === "completed")
    ) {
      parts.push(`外部リンク ${summary.skipped_external_link_count} 件は対象外`);
    }
    if (summary.skipped_locale_link_count > 0) {
      parts.push(`他言語パス ${summary.skipped_locale_link_count} 件を除外`);
    }

    if (parts.length === 0) return null;
    return { text: parts.join(" ／ "), severity };
  }, [summary, status, dismissedNoticeNonce, completionNonce, maxPages]);

  const progressPercent = progress
    ? Math.min(100, Math.round((progress.crawled / Math.max(1, progress.max_pages)) * 100))
    : 0;

  return (
    <div className="flex h-[100dvh] w-screen flex-col overflow-hidden bg-[#0B0F19]">
      <HeaderBar
        urlInput={urlInput}
        onUrlInputChange={setUrlInput}
        maxPages={maxPages}
        onMaxPagesChange={setMaxPages}
        maxDepth={maxDepth}
        onMaxDepthChange={setMaxDepth}
        excludeLocalePaths={excludeLocalePaths}
        onToggleExcludeLocalePaths={() => setExcludeLocalePaths((prev) => !prev)}
        status={status}
        progress={progress}
        summary={summary}
        crawlResult={crawlResult}
        onStartCrawl={() => void handleStartCrawl()}
        onStopCrawl={stopCrawl}
        onOpenAnalytics={() => setAnalyticsOpen(true)}
        onOpenHelp={() => setHelpOpen(true)}
        onExportPng={handleExportPng}
        onCopyShareUrl={handleCopyShareUrl}
      />

      <main className="relative flex-1 overflow-hidden">
        {/* Error toast (dismissible, preserves previous graph result underneath) */}
        {error && (
          <div className="pointer-events-auto absolute left-3 right-3 top-3 z-30 mx-auto flex max-w-xl items-start gap-2 rounded-xl border border-rose-500/45 bg-rose-950/95 px-3.5 py-2.5 text-xs text-rose-100 shadow-2xl backdrop-blur-md sm:left-1/2 sm:right-auto sm:-translate-x-1/2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span className="flex-1 break-words leading-relaxed">{error}</span>
            <button
              type="button"
              onClick={dismissError}
              aria-label="エラーを閉じる"
              className="shrink-0 rounded-md p-0.5 text-rose-300 hover:bg-rose-900 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Live crawling progress bar with percentage & current path */}
        {status === "crawling" && progress && !error && (
          <div className="pointer-events-auto absolute left-3 right-16 top-3 z-20 mx-auto max-w-md rounded-xl border border-amber-500/35 bg-[#111827]/92 px-3.5 py-2.5 shadow-xl backdrop-blur-md md:left-1/2 md:right-auto md:w-[400px] md:-translate-x-1/2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="flex items-center gap-1.5 font-semibold text-amber-300">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                発掘中 {progressPercent}%
              </span>
              <span className="font-mono text-[11px] text-slate-300">
                {progress.crawled} / {progress.max_pages} ページ
                {progress.queued > 0 && (
                  <span className="ml-1.5 text-slate-500">
                    (待機 {progress.queued})
                  </span>
                )}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-500 to-cyan-400 transition-[width] duration-200"
                style={{ width: `${Math.max(4, progressPercent)}%` }}
              />
            </div>
            {progress.current_path && (
              <div className="mt-1 truncate font-mono text-[10px] text-slate-400">
                取得中: {progress.current_path}
              </div>
            )}
          </div>
        )}

        {/* Post-crawl truncation / external skip notice banner */}
        {crawlNotice && !error && status !== "crawling" && (
          <div
            className={`pointer-events-auto absolute left-3 right-16 top-3 z-20 mx-auto flex max-w-xl items-start gap-2 rounded-xl border px-3.5 py-2 text-[11px] shadow-xl backdrop-blur-md md:left-1/2 md:right-auto md:-translate-x-1/2 ${
              crawlNotice.severity === "warn"
                ? "border-amber-500/40 bg-amber-950/90 text-amber-100"
                : "border-slate-700/80 bg-[#111827]/90 text-slate-200"
            }`}
          >
            {crawlNotice.severity === "warn" ? (
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
            ) : (
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" />
            )}
            <span className="flex-1 leading-relaxed">{crawlNotice.text}</span>
            <button
              type="button"
              onClick={() => setDismissedNoticeNonce(completionNonce)}
              aria-label="通知を閉じる"
              className="shrink-0 rounded-md p-0.5 opacity-75 hover:bg-white/10 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Quick first-time graph hint pill (shown only when no top notice/progress is occupying top area) */}
        {nodes.length > 0 && showGraphHint && !error && !crawlNotice && status !== "crawling" && (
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
          rootUrl={rootUrl}
          hideBoilerplate={hideBoilerplate}
          selectedNodeId={selectedNodeId}
          matchedNodeIds={matchedNodeIds}
          hasActiveSearch={hasActiveSearch}
          focusRequest={focusRequest}
          autoFitNonce={completionNonce}
          onSelectNode={handleSelectNode}
          onRegisterPngExporter={handleRegisterPngExporter}
        />

        {/* Idle welcome overlay */}
        {nodes.length === 0 && status !== "crawling" && (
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
            contentOrphanCount={summary?.content_orphan_pages?.length ?? 0}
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
