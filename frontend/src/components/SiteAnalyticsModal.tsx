"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Award,
  Clock,
  Copy,
  GitBranch,
  Info,
  Link2Off,
  Redo2,
  Unlink,
  X,
} from "lucide-react";
import HelpTooltip from "@/components/HelpTooltip";
import type { PageNode, SiteSummary } from "@/types/graph";

interface SiteAnalyticsModalProps {
  open: boolean;
  onClose: () => void;
  summary: SiteSummary | null;
  nodesById: Map<string, PageNode>;
  onSelectAndFocusNode: (nodeId: string) => void;
}

type AnalyticsTab = "top" | "broken" | "redirect" | "orphan" | "duplicate";

const TAB_HELP: Record<AnalyticsTab, { title: string; content: string }> = {
  top: {
    title: "被リンク上位ページ",
    content: "今回取得したページ群の中で、他ページからの被内部リンク（共通ナビ含む）が最も多い上位10件です。上限は「取得ページ数 - 1」になります。",
  },
  broken: {
    title: "リンク切れページ",
    content: "HTTPステータス400以上（404/500等）またはタイムアウト・接続失敗となったページ一覧です。",
  },
  redirect: {
    title: "リダイレクトページ",
    content: "301/302等のリダイレクト応答を返したURLです。古い内部リンクの整理に役立ちます。",
  },
  orphan: {
    title: "孤立ページ（全体 / 本文のみ）",
    content: "「完全孤立」は共通ナビ含め被リンク0のページ、「共通ナビのみ接続」は共通ナビ非表示時にグラフ上で孤立して見えるページです。",
  },
  duplicate: {
    title: "重複タイトル",
    content: "同一の <title> を持つページ群です。SEO改善やテンプレート設定漏れの検知に有効です。",
  },
};

export default function SiteAnalyticsModal({
  open,
  onClose,
  summary,
  nodesById,
  onSelectAndFocusNode,
}: SiteAnalyticsModalProps) {
  const [activeTab, setActiveTab] = useState<AnalyticsTab>("top");

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open || !summary) return null;

  const duplicateEntries = Object.entries(summary.duplicate_titles);
  const contentOrphans = summary.content_orphan_pages ?? [];
  const maxInDegree = Math.max(
    1,
    ...summary.top_linked_pages.map((p) => p.in_degree)
  );

  const handleJump = (url: string) => {
    onSelectAndFocusNode(url);
    onClose();
  };

  const tabs: {
    id: AnalyticsTab;
    label: string;
    count: number;
    tone: string;
  }[] = [
    {
      id: "top",
      label: "被リンク上位",
      count: summary.top_linked_pages.length,
      tone: "text-amber-300",
    },
    {
      id: "broken",
      label: "リンク切れ",
      count: summary.broken_pages.length,
      tone: summary.broken_pages.length > 0 ? "text-rose-300" : "text-slate-400",
    },
    {
      id: "redirect",
      label: "リダイレクト",
      count: summary.redirect_pages.length,
      tone: summary.redirect_pages.length > 0 ? "text-amber-300" : "text-slate-400",
    },
    {
      id: "orphan",
      label: "孤立ページ",
      count: summary.orphan_pages.length,
      tone:
        summary.orphan_pages.length > 0 || contentOrphans.length > 0
          ? "text-purple-300"
          : "text-slate-400",
    },
    {
      id: "duplicate",
      label: "重複タイトル",
      count: duplicateEntries.length,
      tone: duplicateEntries.length > 0 ? "text-cyan-300" : "text-slate-400",
    },
  ];

  const currentTabHelp = TAB_HELP[activeTab];

  const crawlNotes: string[] = [];
  if (summary.stop_reason === "max_pages_reached") {
    crawlNotes.push(
      `上限 ${summary.total_pages} ページ到達のため打ち切り（未探索の内部リンク ${summary.unvisited_queue_count} 件あり）`
    );
  } else if (summary.stop_reason === "timeout") {
    crawlNotes.push(
      `全体タイムアウト（45秒）到達のため打ち切り（未探索 ${summary.unvisited_queue_count} 件）`
    );
  } else if (summary.stop_reason === "stopped") {
    crawlNotes.push("手動停止により取得済みページのみで集計");
  }
  if (summary.skipped_external_link_count > 0) {
    crawlNotes.push(
      `別ドメイン/サブドメインの外部リンク ${summary.skipped_external_link_count} 件は対象外`
    );
  }
  if (summary.skipped_locale_link_count > 0) {
    crawlNotes.push(`他言語パス ${summary.skipped_locale_link_count} 件をスキップ`);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="analytics-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-[#1F2937] bg-[#111827] shadow-2xl sm:rounded-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3.5 sm:px-6 sm:py-4">
          <div>
            <h2
              id="analytics-modal-title"
              className="text-sm font-semibold text-slate-100 sm:text-base"
            >
              サイト構造分析レポート
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-400 sm:text-xs">
              項目をタップするとグラフ上の対象ページへ移動します
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="モーダルを閉じる"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Summary KPI Cards */}
        <div className="space-y-3 border-b border-slate-800/80 bg-slate-950/40 px-4 py-3 sm:px-6 sm:py-4">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
            <div className="rounded-xl border border-slate-800 bg-[#111827]/90 p-2.5 sm:p-3">
              <div className="text-[10px] text-slate-400 sm:text-[11px]">総ページ数</div>
              <div className="mt-0.5 font-mono text-xl font-bold text-slate-100 sm:mt-1 sm:text-2xl">
                {summary.total_pages}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#111827]/90 p-2.5 sm:p-3">
              <div className="text-[10px] text-slate-400 sm:text-[11px]">総内部リンク数</div>
              <div className="mt-0.5 flex items-baseline gap-1.5 sm:mt-1">
                <span className="font-mono text-xl font-bold text-cyan-400 sm:text-2xl">
                  {summary.total_internal_links}
                </span>
                <span className="text-[10px] text-slate-500">
                  (共通 {summary.boilerplate_link_count})
                </span>
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#111827]/90 p-2.5 sm:p-3">
              <div className="flex items-center gap-1 text-[10px] text-slate-400 sm:text-[11px]">
                <GitBranch className="h-3 w-3 text-indigo-400" />
                最大階層
              </div>
              <div className="mt-0.5 font-mono text-xl font-bold text-indigo-400 sm:mt-1 sm:text-2xl">
                {summary.max_depth_reached}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#111827]/90 p-2.5 sm:p-3">
              <div className="flex items-center gap-1 text-[10px] text-slate-400 sm:text-[11px]">
                <Clock className="h-3 w-3 text-amber-400" />
                発掘時間
              </div>
              <div className="mt-0.5 font-mono text-xl font-bold text-amber-400 sm:mt-1 sm:text-2xl">
                {summary.crawl_duration_sec}
                <span className="ml-0.5 text-xs font-normal text-slate-400">秒</span>
              </div>
            </div>
          </div>

          {crawlNotes.length > 0 && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-200">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
              <div>{crawlNotes.join(" ／ ")}</div>
            </div>
          )}
        </div>

        {/* Tabs */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-4 py-2.5 sm:px-6 sm:py-3">
          <div className="no-scrollbar flex flex-1 items-center gap-1.5 overflow-x-auto whitespace-nowrap">
            {tabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    isActive
                      ? "bg-slate-800 text-white ring-1 ring-slate-600"
                      : "text-slate-400 hover:bg-slate-900 hover:text-slate-200"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full bg-slate-950/80 px-1.5 py-0.5 font-mono text-[10px] ${tab.tone}`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
          <HelpTooltip
            title={currentTabHelp.title}
            content={currentTabHelp.content}
            ariaLabel={`${currentTabHelp.title}の説明`}
          />
        </div>

        {/* Tab Content */}
        <div className="dark-scrollbar flex-1 overflow-y-auto px-4 py-3.5 sm:px-6 sm:py-4">
          {activeTab === "top" && (
            <div className="space-y-2">
              <div className="mb-2 text-[11px] text-slate-400">
                取得済み {summary.total_pages} ページ内からの被内部リンク数（共通ナビ含む・最大{" "}
                {Math.max(0, summary.total_pages - 1)}）
              </div>
              {summary.top_linked_pages.length > 0 ? (
                summary.top_linked_pages.map((item, idx) => {
                  const node = nodesById.get(item.url);
                  const pct = Math.round((item.in_degree / maxInDegree) * 100);
                  return (
                    <button
                      key={item.url}
                      type="button"
                      onClick={() => handleJump(item.url)}
                      className="group block w-full rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-left transition hover:border-amber-500/40 hover:bg-slate-900"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-amber-500/15 font-mono text-xs font-semibold text-amber-300">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-slate-100 group-hover:text-amber-300">
                              {node?.title || node?.path || item.url}
                            </div>
                            <div className="truncate font-mono text-[11px] text-slate-400">
                              {item.url}
                            </div>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1 font-mono text-xs font-semibold text-amber-400">
                          <Award className="h-3.5 w-3.5" />
                          {item.in_degree}
                        </div>
                      </div>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-amber-500 to-cyan-400"
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                    </button>
                  );
                })
              ) : (
                <EmptyState
                  icon={<Award className="h-5 w-5 text-slate-500" />}
                  text="対象ページがありません"
                />
              )}
            </div>
          )}

          {activeTab === "broken" && (
            <UrlIssueList
              urls={summary.broken_pages}
              nodesById={nodesById}
              onJump={handleJump}
              emptyText="リンク切れ（4xx/5xx/接続エラー）は検出されませんでした"
              emptyIcon={<Link2Off className="h-5 w-5 text-emerald-400" />}
              badge={(node) => (
                <span className="rounded-md bg-rose-500/20 px-2 py-0.5 font-mono text-[11px] font-semibold text-rose-300">
                  {node?.status_code === 0 ? "ERR" : (node?.status_code ?? "ERR")}
                </span>
              )}
            />
          )}

          {activeTab === "redirect" && (
            <UrlIssueList
              urls={summary.redirect_pages}
              nodesById={nodesById}
              onJump={handleJump}
              emptyText="リダイレクトページは検出されませんでした"
              emptyIcon={<Redo2 className="h-5 w-5 text-emerald-400" />}
              badge={(node) => (
                <span className="rounded-md bg-amber-500/20 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-300">
                  {node?.status_code ?? 301}
                </span>
              )}
            />
          )}

          {activeTab === "orphan" && (
            <div className="space-y-4">
              <div>
                <h3 className="mb-2 text-xs font-semibold text-slate-200">
                  完全孤立ページ（全内部リンク基準で被リンク 0）：{summary.orphan_pages.length} 件
                </h3>
                <UrlIssueList
                  urls={summary.orphan_pages}
                  nodesById={nodesById}
                  onJump={handleJump}
                  emptyText="全内部リンク基準での孤立ページはありません"
                  emptyIcon={<Unlink className="h-5 w-5 text-emerald-400" />}
                  badge={() => (
                    <span className="rounded-md bg-purple-500/20 px-2 py-0.5 text-[11px] font-medium text-purple-300">
                      被リンク 0
                    </span>
                  )}
                />
              </div>

              {contentOrphans.length > 0 && (
                <div className="border-t border-slate-800 pt-4">
                  <h3 className="mb-1 text-xs font-semibold text-slate-200">
                    共通ナビ除外時に孤立して見えるページ：{contentOrphans.length} 件
                  </h3>
                  <p className="mb-2.5 text-[11px] text-slate-400">
                    ヘッダー/フッター等の共通ナビからのみリンクされているページです。「共通ナビを非表示」をOFFにすると接続線が表示されます。
                  </p>
                  <UrlIssueList
                    urls={contentOrphans}
                    nodesById={nodesById}
                    onJump={handleJump}
                    emptyText=""
                    emptyIcon={<Unlink className="h-5 w-5 text-slate-500" />}
                    badge={() => (
                      <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-300">
                        共通ナビのみ
                      </span>
                    )}
                  />
                </div>
              )}
            </div>
          )}

          {activeTab === "duplicate" && (
            <div className="space-y-3">
              {duplicateEntries.length > 0 ? (
                duplicateEntries.map(([title, urls]) => (
                  <div
                    key={title}
                    className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5"
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <Copy className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
                        <span className="truncate text-xs font-semibold text-slate-100">
                          {title}
                        </span>
                      </div>
                      <span className="shrink-0 rounded-full bg-cyan-500/15 px-2 py-0.5 font-mono text-[10px] text-cyan-300">
                        {urls.length} ページ
                      </span>
                    </div>
                    <div className="space-y-1">
                      {urls.map((url) => (
                        <button
                          key={url}
                          type="button"
                          onClick={() => handleJump(url)}
                          className="block w-full truncate rounded-lg bg-slate-900/80 px-2.5 py-2 text-left font-mono text-[11px] text-slate-300 transition hover:bg-slate-800 hover:text-cyan-300 sm:py-1.5"
                        >
                          {url}
                        </button>
                      ))}
                    </div>
                  </div>
                ))
              ) : (
                <EmptyState
                  icon={<AlertTriangle className="h-5 w-5 text-emerald-400" />}
                  text="重複タイトルは検出されませんでした"
                />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function EmptyState({
  icon,
  text,
}: {
  icon: React.ReactNode;
  text: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-slate-800/80 bg-slate-950/40 py-8 text-center">
      <div className="mb-2 rounded-full bg-slate-900 p-2.5">{icon}</div>
      <p className="text-xs text-slate-400">{text}</p>
    </div>
  );
}

function UrlIssueList({
  urls,
  nodesById,
  onJump,
  emptyText,
  emptyIcon,
  badge,
}: {
  urls: string[];
  nodesById: Map<string, PageNode>;
  onJump: (url: string) => void;
  emptyText: string;
  emptyIcon: React.ReactNode;
  badge: (node: PageNode | undefined) => React.ReactNode;
}) {
  if (urls.length === 0) {
    return <EmptyState icon={emptyIcon} text={emptyText} />;
  }

  return (
    <div className="space-y-1.5">
      {urls.map((url) => {
        const node = nodesById.get(url);
        return (
          <button
            key={url}
            type="button"
            onClick={() => onJump(url)}
            className="group flex w-full items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-3 text-left transition hover:border-slate-600 hover:bg-slate-900 sm:py-2.5"
          >
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-medium text-slate-200 group-hover:text-white">
                {node?.title || node?.path || url}
              </div>
              <div className="truncate font-mono text-[11px] text-slate-400">
                {url}
              </div>
            </div>
            <div className="shrink-0">{badge(node)}</div>
          </button>
        );
      })}
    </div>
  );
}
