"use client";

import { BarChart3, Compass, Loader2, Play, Square } from "lucide-react";
import ExportButton from "@/components/ExportButton";
import type {
  CrawlProgress,
  CrawlResult,
  CrawlStatus,
  SiteSummary,
} from "@/types/graph";

interface HeaderBarProps {
  urlInput: string;
  onUrlInputChange: (value: string) => void;
  maxPages: number;
  onMaxPagesChange: (value: number) => void;
  maxDepth: number;
  onMaxDepthChange: (value: number) => void;
  status: CrawlStatus;
  progress: CrawlProgress | null;
  summary: SiteSummary | null;
  crawlResult: CrawlResult | null;
  onStartCrawl: () => void;
  onStopCrawl: () => void;
  onOpenAnalytics: () => void;
}

export default function HeaderBar({
  urlInput,
  onUrlInputChange,
  maxPages,
  onMaxPagesChange,
  maxDepth,
  onMaxDepthChange,
  status,
  progress,
  summary,
  crawlResult,
  onStartCrawl,
  onStopCrawl,
  onOpenAnalytics,
}: HeaderBarProps) {
  const isCrawling = status === "crawling";
  const hasResult = Boolean(summary && crawlResult && crawlResult.nodes.length > 0);

  const issueCount = summary
    ? summary.broken_pages.length +
      summary.orphan_pages.length +
      Object.keys(summary.duplicate_titles).length
    : 0;

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!isCrawling) {
      onStartCrawl();
    }
  };

  return (
    <header className="z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[#1F2937] bg-[#111827]/90 px-4 backdrop-blur-md">
      {/* Brand */}
      <div className="flex shrink-0 items-center gap-2.5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/30">
          <Compass className="h-4 w-4" />
        </div>
        <div className="hidden lg:block">
          <div className="text-sm font-semibold leading-none tracking-tight text-slate-100">
            Web Archaeologist
          </div>
          <div className="mt-0.5 text-[10px] tracking-wider text-slate-400">
            SITE STRUCTURE EXCAVATOR
          </div>
        </div>
      </div>

      {/* Crawl input bar */}
      <form
        onSubmit={handleSubmit}
        className="flex min-w-0 flex-1 max-w-2xl items-center gap-2"
      >
        <div className="relative min-w-0 flex-1">
          <input
            type="text"
            inputMode="url"
            required
            value={urlInput}
            onChange={(e) => onUrlInputChange(e.target.value)}
            placeholder="https://example.com"
            disabled={isCrawling}
            aria-label="クロール対象URL"
            className="h-9 w-full rounded-lg border border-slate-700/80 bg-slate-950/80 px-3 text-sm text-slate-100 placeholder-slate-500 outline-none transition focus:border-amber-400/80 focus:ring-1 focus:ring-amber-400/40 disabled:opacity-60"
          />
        </div>

        <select
          value={maxPages}
          onChange={(e) => onMaxPagesChange(Number(e.target.value))}
          disabled={isCrawling}
          aria-label="最大ページ数"
          className="h-9 shrink-0 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 text-xs text-slate-200 outline-none transition hover:border-slate-600 focus:border-amber-400/80 disabled:opacity-60"
        >
          <option value={30}>最大 30p</option>
          <option value={50}>最大 50p</option>
          <option value={100}>最大 100p</option>
        </select>

        <select
          value={maxDepth}
          onChange={(e) => onMaxDepthChange(Number(e.target.value))}
          disabled={isCrawling}
          aria-label="最大階層"
          className="h-9 shrink-0 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 text-xs text-slate-200 outline-none transition hover:border-slate-600 focus:border-amber-400/80 disabled:opacity-60"
        >
          <option value={2}>階層 2</option>
          <option value={3}>階層 3</option>
          <option value={4}>階層 4</option>
        </select>

        {isCrawling ? (
          <button
            type="button"
            onClick={onStopCrawl}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-rose-500 px-3.5 text-xs font-semibold text-white shadow-sm shadow-rose-950/50 transition hover:bg-rose-400"
          >
            <Square className="h-3 w-3 fill-current" />
            停止
          </button>
        ) : (
          <button
            type="submit"
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 text-xs font-semibold text-slate-950 shadow-sm shadow-amber-950/50 transition hover:bg-amber-400"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            発掘開始
          </button>
        )}
      </form>

      {/* Progress & Right Actions */}
      <div className="flex shrink-0 items-center gap-2">
        {progress && (
          <div className="hidden md:flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-1.5 text-xs">
            {isCrawling ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" />
            ) : (
              <span
                className={`h-2 w-2 rounded-full ${
                  status === "completed"
                    ? "bg-emerald-400"
                    : status === "stopped"
                      ? "bg-amber-400"
                      : status === "error"
                        ? "bg-rose-400"
                        : "bg-slate-500"
                }`}
              />
            )}
            <span className="font-mono text-slate-200">
              {progress.crawled}
              <span className="text-slate-500">/{progress.max_pages}</span>
            </span>
          </div>
        )}

        <button
          type="button"
          disabled={!hasResult}
          onClick={onOpenAnalytics}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/90 px-3 text-xs font-medium text-slate-200 transition hover:border-cyan-500/50 hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-45"
        >
          <BarChart3 className="h-3.5 w-3.5 text-cyan-400" />
          <span className="hidden sm:inline">分析レポート</span>
          {hasResult && issueCount > 0 && (
            <span className="ml-0.5 rounded-full bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300 ring-1 ring-rose-500/30">
              {issueCount}
            </span>
          )}
        </button>

        <ExportButton crawlResult={crawlResult} disabled={isCrawling} />
      </div>
    </header>
  );
}
