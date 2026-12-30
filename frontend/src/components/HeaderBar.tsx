"use client";

import { BarChart3, Compass, HelpCircle, Loader2, Play, Square } from "lucide-react";
import ExportButton from "@/components/ExportButton";
import HelpTooltip from "@/components/HelpTooltip";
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
  onOpenHelp: () => void;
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
  onOpenHelp,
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
    <header className="z-30 shrink-0 border-b border-[#1F2937] bg-[#111827]/92 px-3 py-2 backdrop-blur-md lg:flex lg:h-14 lg:items-center lg:justify-between lg:gap-3 lg:px-4 lg:py-0">
      {/* Row 1 (mobile) / Left & Right sections (desktop via contents) */}
      <div className="flex items-center justify-between gap-2 lg:contents">
        {/* Brand */}
        <div className="flex shrink-0 items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/30">
            <Compass className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-semibold leading-none tracking-tight text-slate-100">
              Web Archaeologist
            </div>
            <div className="mt-0.5 hidden text-[10px] tracking-wider text-slate-400 xl:block">
              SITE STRUCTURE EXCAVATOR
            </div>
          </div>
        </div>

        {/* Right Actions (shown in Row 1 on mobile, right end on desktop) */}
        <div className="flex shrink-0 items-center gap-1.5 lg:order-3 lg:gap-2">
          {progress && (
            <div className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950/75 px-2 py-1.5 text-[11px] sm:px-2.5 sm:text-xs">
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
            title="サイト構造分析レポート"
            aria-label="サイト構造分析レポートを開く"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 text-xs font-medium text-slate-200 transition hover:border-cyan-500/50 hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-45 sm:px-3"
          >
            <BarChart3 className="h-4 w-4 text-cyan-400 sm:h-3.5 sm:w-3.5" />
            <span className="hidden sm:inline">分析レポート</span>
            {hasResult && issueCount > 0 && (
              <span className="rounded-full bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300 ring-1 ring-rose-500/30">
                {issueCount}
              </span>
            )}
          </button>

          <ExportButton crawlResult={crawlResult} disabled={isCrawling} />

          <button
            type="button"
            onClick={onOpenHelp}
            title="使い方ガイド"
            aria-label="使い方ガイドを開く"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-900/90 text-slate-300 transition hover:border-amber-400/60 hover:bg-slate-800 hover:text-amber-300 sm:w-auto sm:gap-1.5 sm:px-2.5"
          >
            <HelpCircle className="h-4 w-4 text-amber-400 sm:h-3.5 sm:w-3.5" />
            <span className="hidden xl:inline text-xs font-medium">使い方</span>
          </button>
        </div>
      </div>

      {/* Crawl Form: Row 2 (+ compact options row on narrow phones) on mobile, Center on desktop */}
      <form
        onSubmit={handleSubmit}
        className="mt-2 flex flex-col gap-1.5 lg:order-2 lg:mt-0 lg:flex-1 lg:max-w-2xl lg:flex-row lg:items-center lg:gap-2"
      >
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <input
            type="text"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            value={urlInput}
            onChange={(e) => onUrlInputChange(e.target.value)}
            placeholder="https://example.com"
            disabled={isCrawling}
            aria-label="クロール対象URL"
            className="h-10 min-w-0 flex-1 rounded-lg border border-slate-700/80 bg-slate-950/85 px-3 text-base text-slate-100 placeholder-slate-500 outline-none transition focus:border-amber-400/80 focus:ring-1 focus:ring-amber-400/40 disabled:opacity-60 lg:h-9 lg:text-sm"
          />

          {/* Mobile action button right next to URL input */}
          <div className="shrink-0 lg:hidden">
            {isCrawling ? (
              <button
                type="button"
                onClick={onStopCrawl}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-rose-500 px-3.5 text-xs font-semibold text-white shadow-sm shadow-rose-950/50 transition hover:bg-rose-400 active:scale-[0.98]"
              >
                <Square className="h-3 w-3 fill-current" />
                停止
              </button>
            ) : (
              <button
                type="submit"
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 text-xs font-semibold text-slate-950 shadow-sm shadow-amber-950/50 transition hover:bg-amber-400 active:scale-[0.98]"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                発掘
              </button>
            )}
          </div>
        </div>

        {/* Crawl Depth & Page Options */}
        <div className="flex items-center gap-1.5 lg:shrink-0">
          <select
            value={maxPages}
            onChange={(e) => onMaxPagesChange(Number(e.target.value))}
            disabled={isCrawling}
            aria-label="最大ページ数"
            className="h-8 flex-1 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2 text-xs text-slate-200 outline-none transition hover:border-slate-600 focus:border-amber-400/80 disabled:opacity-60 lg:h-9 lg:flex-none lg:px-2.5"
          >
            <option value={30}>最大 30ページ</option>
            <option value={50}>最大 50ページ</option>
            <option value={100}>最大 100ページ</option>
          </select>

          <select
            value={maxDepth}
            onChange={(e) => onMaxDepthChange(Number(e.target.value))}
            disabled={isCrawling}
            aria-label="最大階層"
            className="h-8 flex-1 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2 text-xs text-slate-200 outline-none transition hover:border-slate-600 focus:border-amber-400/80 disabled:opacity-60 lg:h-9 lg:flex-none lg:px-2.5"
          >
            <option value={2}>最大 階層 2</option>
            <option value={3}>最大 階層 3</option>
            <option value={4}>最大 階層 4</option>
          </select>

          <HelpTooltip
            title="クロール範囲の設定"
            content="最大ページ数は取得するページ数の上限、最大階層は起点URLから何クリック先まで辿るかを指定します（最大45秒で自動完了します）。"
            ariaLabel="クロール範囲設定のヘルプ"
          />

          {/* Desktop action button */}
          <div className="hidden lg:block">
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
          </div>
        </div>
      </form>
    </header>
  );
}
