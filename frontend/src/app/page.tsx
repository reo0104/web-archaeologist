"use client";

import { useCallback, useMemo, useState } from "react";
import { Compass, Play, Square } from "lucide-react";
import GraphCanvas, { type GraphFocusRequest } from "@/components/GraphCanvas";
import { useCrawlStream } from "@/hooks/useCrawlStream";
import type { PageNode } from "@/types/graph";

const EMPTY_MATCHES = new Set<string>();

export default function HomePage() {
  const [urlInput, setUrlInput] = useState("https://");
  const [maxPages, setMaxPages] = useState<number>(50);
  const [maxDepth, setMaxDepth] = useState<number>(3);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<GraphFocusRequest | null>(null);

  const { status, nodes, edges, progress, error, startCrawl, stopCrawl } =
    useCrawlStream();

  const isCrawling = status === "crawling";

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setSelectedNodeId(null);
      setFocusRequest(null);
      await startCrawl({
        url: urlInput,
        max_pages: maxPages,
        max_depth: maxDepth,
      });
    },
    [urlInput, maxPages, maxDepth, startCrawl]
  );

  const handleSelectNode = useCallback((node: PageNode | null) => {
    setSelectedNodeId(node ? node.id : null);
  }, []);

  const nodeCountLabel = useMemo(() => {
    if (!progress) return null;
    return `${progress.crawled} / ${progress.max_pages} ページ`;
  }, [progress]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#0B0F19]">
      <header className="z-20 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[#1F2937] bg-[#111827]/90 px-4 backdrop-blur-md">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/30">
            <Compass className="h-4 w-4" />
          </div>
          <span className="text-sm font-semibold tracking-tight text-slate-100">
            Web Archaeologist
          </span>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 max-w-2xl items-center gap-2">
          <input
            type="url"
            required
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://example.com"
            disabled={isCrawling}
            className="h-9 flex-1 rounded-lg border border-slate-700/80 bg-slate-900/90 px-3 text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-amber-400/80 focus:ring-1 focus:ring-amber-400/40 disabled:opacity-60"
          />
          <select
            value={maxPages}
            onChange={(e) => setMaxPages(Number(e.target.value))}
            disabled={isCrawling}
            aria-label="最大ページ数"
            className="h-9 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 text-xs text-slate-200 outline-none focus:border-amber-400/80"
          >
            <option value={30}>30ページ</option>
            <option value={50}>50ページ</option>
            <option value={100}>100ページ</option>
          </select>
          <select
            value={maxDepth}
            onChange={(e) => setMaxDepth(Number(e.target.value))}
            disabled={isCrawling}
            aria-label="最大階層"
            className="h-9 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 text-xs text-slate-200 outline-none focus:border-amber-400/80"
          >
            <option value={2}>階層 2</option>
            <option value={3}>階層 3</option>
            <option value={4}>階層 4</option>
          </select>
          {isCrawling ? (
            <button
              type="button"
              onClick={stopCrawl}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-rose-500/90 px-3.5 text-xs font-semibold text-white transition hover:bg-rose-500"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              停止
            </button>
          ) : (
            <button
              type="submit"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              発掘開始
            </button>
          )}
        </form>

        <div className="min-w-[120px] text-right text-xs text-slate-400">
          {nodeCountLabel ? <span>{nodeCountLabel}</span> : <span>待機中</span>}
        </div>
      </header>

      <main className="relative flex-1 overflow-hidden">
        {error && (
          <div className="absolute left-1/2 top-4 z-30 -translate-x-1/2 rounded-lg border border-rose-500/40 bg-rose-950/90 px-4 py-2 text-xs text-rose-200 shadow-lg backdrop-blur-md">
            {error}
          </div>
        )}

        <GraphCanvas
          nodes={nodes}
          edges={edges}
          hideBoilerplate={true}
          selectedNodeId={selectedNodeId}
          matchedNodeIds={EMPTY_MATCHES}
          hasActiveSearch={false}
          focusRequest={focusRequest}
          onSelectNode={handleSelectNode}
        />

        {status === "idle" && nodes.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="max-w-md rounded-2xl border border-slate-800/80 bg-[#111827]/75 px-8 py-7 text-center shadow-2xl backdrop-blur-md">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/30">
                <Compass className="h-6 w-6" />
              </div>
              <h1 className="text-lg font-semibold text-slate-100">
                Webサイトの構造を発掘する
              </h1>
              <p className="mt-2 text-xs leading-relaxed text-slate-400">
                URLを入力して「発掘開始」を押すと、内部ページとリンク構造をリアルタイムでネットワークグラフとして可視化します。
              </p>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
