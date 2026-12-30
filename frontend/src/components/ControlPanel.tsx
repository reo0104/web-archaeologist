"use client";

import { useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  EyeOff,
  Filter,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import HelpTooltip from "@/components/HelpTooltip";
import type { PageNode, StatusFilter } from "@/types/graph";

interface ControlPanelProps {
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  matchedNodes: PageNode[];
  onFocusNode: (nodeId: string) => void;
  hideBoilerplate: boolean;
  onToggleHideBoilerplate: () => void;
  boilerplateEdgeCount: number;
  contentOrphanCount: number;
  statusFilter: StatusFilter;
  onStatusFilterChange: (filter: StatusFilter) => void;
  depthFilter: number | null;
  onDepthFilterChange: (depth: number | null) => void;
  totalNodeCount: number;
  visibleNodeCount: number;
}

const LEGEND_ITEMS = [
  { label: "起点 (二重リング)", color: "#F59E0B" },
  { label: "階層 1", color: "#06B6D4" },
  { label: "階層 2", color: "#6366F1" },
  { label: "階層 3+", color: "#A855F7" },
  { label: "エラー (4xx/接続不可)", color: "#EF4444" },
];

export default function ControlPanel({
  searchQuery,
  onSearchQueryChange,
  matchedNodes,
  onFocusNode,
  hideBoilerplate,
  onToggleHideBoilerplate,
  boilerplateEdgeCount,
  contentOrphanCount,
  statusFilter,
  onStatusFilterChange,
  depthFilter,
  onDepthFilterChange,
  totalNodeCount,
  visibleNodeCount,
}: ControlPanelProps) {
  const [collapsed, setCollapsed] = useState(true);

  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth >= 768) {
      setCollapsed(false);
    }
  }, []);

  const hasSearch = searchQuery.trim().length > 0;
  const hasFilters = statusFilter !== "all" || depthFilter !== null;
  const activeFilterCount =
    (statusFilter !== "all" ? 1 : 0) + (depthFilter !== null ? 1 : 0) + (hasSearch ? 1 : 0);

  const handleSelectMatchedNode = (nodeId: string) => {
    onFocusNode(nodeId);
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setCollapsed(true);
    }
  };

  const handleSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && matchedNodes.length > 0) {
      event.preventDefault();
      handleSelectMatchedNode(matchedNodes[0].id);
    }
  };

  if (collapsed) {
    return (
      <div className="pointer-events-auto absolute bottom-4 left-3 z-20 md:bottom-5 md:left-5">
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          className="flex items-center gap-2 rounded-full border border-[#1F2937] bg-[#111827]/92 px-3.5 py-2.5 text-xs font-semibold text-slate-100 shadow-2xl backdrop-blur-md transition hover:border-amber-400/50 hover:bg-slate-900 active:scale-[0.98]"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-amber-400" />
          <span>探索・フィルタ</span>
          {totalNodeCount > 0 && (
            <span className="rounded-full bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
              {visibleNodeCount}/{totalNodeCount}
            </span>
          )}
          {activeFilterCount > 0 && (
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
          )}
          <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
        </button>
      </div>
    );
  }

  return (
    <aside className="pointer-events-auto absolute bottom-3 left-3 right-3 z-20 max-h-[62dvh] overflow-hidden rounded-2xl border border-[#1F2937] bg-[#111827]/92 shadow-2xl backdrop-blur-md md:bottom-5 md:left-5 md:right-auto md:max-h-none md:w-[296px]">
      <div className="flex items-center justify-between px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-3.5 w-3.5 text-amber-400" />
          <span className="text-xs font-semibold text-slate-200">
            探索コントロール
          </span>
          {totalNodeCount > 0 && (
            <span className="rounded-md bg-slate-800/90 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
              {visibleNodeCount}/{totalNodeCount}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setCollapsed(true)}
          aria-label="探索コントロールを折りたたむ"
          className="rounded-md p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-200"
        >
          <ChevronDown className="h-4 w-4" />
        </button>
      </div>

      <div className="dark-scrollbar max-h-[calc(62dvh-44px)] space-y-3.5 overflow-y-auto border-t border-slate-800/90 px-3.5 py-3 md:max-h-none">
        <div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="URL・タイトルを検索..."
              className="h-9 w-full rounded-lg border border-slate-700/80 bg-slate-950/80 pl-8 pr-8 text-base text-slate-100 placeholder-slate-500 outline-none focus:border-emerald-400/70 focus:ring-1 focus:ring-emerald-400/30 md:h-8 md:text-xs"
            />
            {hasSearch && (
              <button
                type="button"
                onClick={() => onSearchQueryChange("")}
                aria-label="検索クリア"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-500 hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {hasSearch && (
            <div className="mt-1.5">
              <div className="mb-1 flex items-center justify-between text-[10px] text-slate-400">
                <span>一致: {matchedNodes.length} 件</span>
                {matchedNodes.length > 0 && <span>タップ/Enterで移動</span>}
              </div>
              {matchedNodes.length > 0 ? (
                <ul className="dark-scrollbar max-h-32 space-y-1 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950/75 p-1">
                  {matchedNodes.slice(0, 12).map((node) => (
                    <li key={node.id}>
                      <button
                        type="button"
                        onClick={() => handleSelectMatchedNode(node.id)}
                        className="w-full rounded-md px-2 py-1.5 text-left transition hover:bg-slate-800"
                      >
                        <div className="truncate text-[11px] font-medium text-emerald-300">
                          {node.title || node.path}
                        </div>
                        <div className="truncate font-mono text-[10px] text-slate-400">
                          {node.path}
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-2.5 py-2 text-[11px] text-slate-500">
                  該当するページが見つかりません
                </div>
              )}
            </div>
          )}
        </div>

        {/* Boilerplate Navigation Toggle */}
        <div className="rounded-xl border border-slate-800/90 bg-slate-950/60 px-3 py-2.5">
          <div className="flex items-center justify-between">
            <div className="min-w-0 pr-2">
              <div className="flex items-center gap-1 text-xs font-medium text-slate-200">
                <EyeOff className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span>共通ナビを非表示</span>
                <HelpTooltip
                  title="共通ナビ（Boilerplate）除外"
                  content="ヘッダー・フッター・ナビ内のみのリンクや全ページの70%以上から貼られた共通リンクを隠し、グラフの毛玉化を防いでコンテンツ本来の繋がりを見やすくします。"
                  ariaLabel="共通ナビ非表示のヘルプ"
                />
              </div>
              <div className="mt-0.5 text-[10px] text-slate-400">
                ヘッダー/フッター等 ({boilerplateEdgeCount}本)
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={hideBoilerplate}
              onClick={onToggleHideBoilerplate}
              className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition md:h-5 md:w-9 ${
                hideBoilerplate ? "bg-amber-500" : "bg-slate-700"
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition md:h-3.5 md:w-3.5 ${
                  hideBoilerplate
                    ? "translate-x-5 md:translate-x-4"
                    : "translate-x-1"
                }`}
              />
            </button>
          </div>
          {hideBoilerplate && contentOrphanCount > 0 && (
            <div className="mt-1.5 border-t border-slate-800/80 pt-1.5 text-[10px] leading-snug text-slate-400">
              ※ 共通ナビからのみ繋がる {contentOrphanCount} ページは非表示時に孤立して見えます（OFFで全線表示）
            </div>
          )}
        </div>

        {/* Status & Depth Filters */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1 text-[11px] font-medium text-slate-300">
              <Filter className="h-3 w-3 text-slate-400" />
              フィルタ
              <HelpTooltip
                title="ノードの絞り込み"
                content="リンク切れ（エラーのみ）やリダイレクト、特定のクリック階層にあるページだけをグラフ上に抽出して確認できます。"
                ariaLabel="フィルタのヘルプ"
              />
            </span>
            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  onStatusFilterChange("all");
                  onDepthFilterChange(null);
                }}
                className="text-[11px] text-amber-400 hover:text-amber-300"
              >
                リセット
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <select
              value={statusFilter}
              onChange={(e) =>
                onStatusFilterChange(e.target.value as StatusFilter)
              }
              aria-label="ステータスフィルタ"
              className="h-9 rounded-lg border border-slate-700/80 bg-slate-950/80 px-2 text-xs text-slate-200 outline-none focus:border-amber-400/70 md:h-8 md:text-[11px]"
            >
              <option value="all">全ステータス</option>
              <option value="healthy">正常 (2xx)</option>
              <option value="broken">エラーのみ</option>
              <option value="redirect">リダイレクト</option>
            </select>

            <select
              value={depthFilter === null ? "all" : String(depthFilter)}
              onChange={(e) =>
                onDepthFilterChange(
                  e.target.value === "all" ? null : Number(e.target.value)
                )
              }
              aria-label="階層フィルタ"
              className="h-9 rounded-lg border border-slate-700/80 bg-slate-950/80 px-2 text-xs text-slate-200 outline-none focus:border-amber-400/70 md:h-8 md:text-[11px]"
            >
              <option value="all">全階層</option>
              <option value="0">階層 0 (起点)</option>
              <option value="1">階層 1</option>
              <option value="2">階層 2</option>
              <option value="3">階層 3+</option>
            </select>
          </div>
        </div>

        {/* Legend */}
        <div className="border-t border-slate-800/80 pt-2.5">
          <div className="mb-1.5 flex items-center justify-between text-[10px] text-slate-400">
            <span className="flex items-center gap-1">
              凡例
              <HelpTooltip
                title="色とサイズの見方"
                content="色は起点ページからの最短クリック階層（赤はリンク切れ）、円の大きさは取得済みページ内での被内部リンク数（多いほど重要）を表します。起点ページは二重リングで強調されます。"
                ariaLabel="凡例のヘルプ"
              />
            </span>
            <span className="text-slate-300">円の大きさ = 被リンク数</span>
          </div>
          <div className="grid grid-cols-2 gap-x-2 gap-y-1">
            {LEGEND_ITEMS.map((item) => (
              <div
                key={item.label}
                className="flex items-center gap-1.5 text-[10px] text-slate-300"
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: item.color }}
                />
                <span className="truncate">{item.label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
}
