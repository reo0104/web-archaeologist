"use client";

import { useMemo, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Copy,
  Crosshair,
  ExternalLink,
  Globe,
  Hash,
  Layers,
  X,
} from "lucide-react";
import HelpTooltip from "@/components/HelpTooltip";
import type { PageEdge, PageNode } from "@/types/graph";

interface NodeDetailPanelProps {
  node: PageNode | null;
  allNodesById: Map<string, PageNode>;
  edges: PageEdge[];
  onClose: () => void;
  onNavigateToNode: (nodeId: string) => void;
  onFocusNodeOnly: (nodeId: string) => void;
}

function getStatusBadgeClasses(node: PageNode): string {
  if (node.is_broken) {
    return "bg-rose-500/15 text-rose-300 ring-rose-500/35";
  }
  if (node.is_redirect) {
    return "bg-amber-500/15 text-amber-300 ring-amber-500/35";
  }
  if (node.status_code >= 200 && node.status_code < 300) {
    return "bg-emerald-500/15 text-emerald-300 ring-emerald-500/35";
  }
  return "bg-slate-700/60 text-slate-300 ring-slate-600";
}

function getHeadingIndentClass(level: number): string {
  switch (level) {
    case 1:
      return "pl-0 text-slate-100 font-semibold";
    case 2:
      return "pl-3 text-slate-200 font-medium";
    case 3:
      return "pl-6 text-slate-300";
    case 4:
      return "pl-9 text-slate-400";
    case 5:
      return "pl-12 text-slate-400";
    default:
      return "pl-14 text-slate-500";
  }
}

export default function NodeDetailPanel({
  node,
  allNodesById,
  edges,
  onClose,
  onNavigateToNode,
  onFocusNodeOnly,
}: NodeDetailPanelProps) {
  const [copied, setCopied] = useState(false);
  const [activeLinkTab, setActiveLinkTab] = useState<"in" | "out" | "ext">("in");

  const { inboundLinks, outboundLinks } = useMemo(() => {
    if (!node) return { inboundLinks: [], outboundLinks: [] };

    const inbound: { node: PageNode; isBoilerplate: boolean }[] = [];
    const outbound: { node: PageNode; isBoilerplate: boolean }[] = [];

    for (const edge of edges) {
      if (edge.target === node.id) {
        const sourceNode = allNodesById.get(edge.source);
        if (sourceNode) {
          inbound.push({ node: sourceNode, isBoilerplate: edge.is_boilerplate });
        }
      } else if (edge.source === node.id) {
        const targetNode = allNodesById.get(edge.target);
        if (targetNode) {
          outbound.push({ node: targetNode, isBoilerplate: edge.is_boilerplate });
        }
      }
    }

    inbound.sort((a, b) => Number(a.isBoilerplate) - Number(b.isBoilerplate));
    outbound.sort((a, b) => Number(a.isBoilerplate) - Number(b.isBoilerplate));

    return { inboundLinks: inbound, outboundLinks: outbound };
  }, [node, edges, allNodesById]);

  if (!node) return null;

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(node.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
  };

  return (
    <>
      {/* Mobile-only backdrop above bottom sheet so tapping graph dismisses sheet cleanly */}
      <div
        onClick={onClose}
        aria-hidden="true"
        className="fixed inset-0 z-20 bg-slate-950/45 md:hidden"
      />

      <aside className="pointer-events-auto absolute inset-x-0 bottom-0 z-30 flex h-[68dvh] flex-col rounded-t-2xl border-t border-[#1F2937] bg-[#111827]/95 shadow-2xl backdrop-blur-xl md:inset-x-auto md:bottom-0 md:right-0 md:top-0 md:z-20 md:h-auto md:w-[360px] md:rounded-none md:border-l md:border-t-0">
        {/* Mobile sheet handle */}
        <div className="flex justify-center pt-2 md:hidden">
          <div className="h-1 w-10 rounded-full bg-slate-700" />
        </div>

        {/* Top header */}
        <div className="flex items-start justify-between gap-2 border-b border-slate-800 px-4 py-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex items-center rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold ring-1 ${getStatusBadgeClasses(node)}`}
              >
                {node.status_code === 0 ? "ERR" : node.status_code}
              </span>
              <span className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                <Layers className="h-3 w-3 text-cyan-400" />
                階層 {node.depth}
              </span>
              {node.is_redirect && (
                <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                  Redirect
                </span>
              )}
            </div>
            <h2 className="mt-1.5 break-words text-sm font-semibold leading-snug text-slate-100">
              {node.title || "(タイトルなし)"}
            </h2>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => {
                onFocusNodeOnly(node.id);
                if (typeof window !== "undefined" && window.innerWidth < 768) {
                  onClose();
                }
              }}
              title="グラフ上でこのノードへフォーカス"
              aria-label="グラフ上でフォーカス"
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-amber-300"
            >
              <Crosshair className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="詳細パネルを閉じる"
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="dark-scrollbar flex-1 space-y-5 overflow-y-auto px-4 py-4">
          {/* URL & Actions */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2">
              <span className="min-w-0 flex-1 break-all font-mono text-[11px] text-slate-300">
                {node.url}
              </span>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  title="URLをコピー"
                  className="rounded-md p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
                <a
                  href={node.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="新しいタブで開く"
                  className="rounded-md p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>

            {node.meta_description && (
              <p className="text-xs leading-relaxed text-slate-400">
                {node.meta_description}
              </p>
            )}

            {node.canonical_url && node.canonical_url !== node.url && (
              <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
                <span className="font-semibold">Canonical: </span>
                <span className="break-all font-mono">{node.canonical_url}</span>
              </div>
            )}
          </div>

          {/* Link Stats */}
          <div>
            <div className="mb-1.5 flex items-center gap-1 text-[11px] font-medium text-slate-400">
              <span>リンク統計</span>
              <HelpTooltip
                title="リンク指標の意味"
                content="被リンク＝他ページからこのページへ貼られた内部リンク数（多いほど重要）、発リンク＝このページから他ページへの内部リンク数、外部リンク＝別ドメインへのリンク数です。"
                ariaLabel="リンク統計のヘルプ"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2.5 text-center">
                <div className="text-[10px] text-slate-400">被リンク</div>
                <div className="mt-0.5 font-mono text-lg font-semibold text-amber-400">
                  {node.in_degree}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2.5 text-center">
                <div className="text-[10px] text-slate-400">発リンク</div>
                <div className="mt-0.5 font-mono text-lg font-semibold text-cyan-400">
                  {node.out_degree}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-2.5 text-center">
                <div className="text-[10px] text-slate-400">外部リンク</div>
                <div className="mt-0.5 font-mono text-lg font-semibold text-indigo-400">
                  {node.external_link_count}
                </div>
              </div>
            </div>
          </div>

          {/* Heading Tree (H1 - H6) */}
          <section>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <Hash className="h-3.5 w-3.5 text-amber-400" />
                見出し構造 (H1〜H6)
                <HelpTooltip
                  title="見出しツリー"
                  content="ページ内のH1〜H6見出しをHTML出現順にインデント表示します。文書構造の整理や見出し階層の飛びを確認できます。"
                  ariaLabel="見出し構造のヘルプ"
                />
              </h3>
              <span className="font-mono text-[10px] text-slate-500">
                {node.headings.length} 件
              </span>
            </div>

            {node.headings.length > 0 ? (
              <ul className="dark-scrollbar max-h-48 space-y-1 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/60 p-2.5">
                {node.headings.map((h, idx) => (
                  <li
                    key={`${h.level}-${idx}`}
                    className={`flex items-baseline gap-1.5 text-xs leading-snug ${getHeadingIndentClass(h.level)}`}
                  >
                    <span className="shrink-0 rounded bg-slate-800 px-1 py-0.5 font-mono text-[9px] text-cyan-300">
                      H{h.level}
                    </span>
                    <span className="break-words">{h.text}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="rounded-xl border border-slate-800/80 bg-slate-950/40 px-3 py-3 text-center text-xs text-slate-500">
                見出しタグが見つかりませんでした
              </div>
            )}
          </section>

          {/* Inbound / Outbound / External Links */}
          <section>
            <div className="mb-2 grid grid-cols-3 rounded-xl border border-slate-800 bg-slate-950/70 p-1 text-[11px]">
              <button
                type="button"
                onClick={() => setActiveLinkTab("in")}
                className={`flex items-center justify-center gap-1 rounded-lg py-2 font-medium transition md:py-1.5 ${
                  activeLinkTab === "in"
                    ? "bg-slate-800 text-amber-300"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <ArrowDownLeft className="h-3 w-3" />
                リンク元 ({inboundLinks.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveLinkTab("out")}
                className={`flex items-center justify-center gap-1 rounded-lg py-2 font-medium transition md:py-1.5 ${
                  activeLinkTab === "out"
                    ? "bg-slate-800 text-cyan-300"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <ArrowUpRight className="h-3 w-3" />
                リンク先 ({outboundLinks.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveLinkTab("ext")}
                className={`flex items-center justify-center gap-1 rounded-lg py-2 font-medium transition md:py-1.5 ${
                  activeLinkTab === "ext"
                    ? "bg-slate-800 text-indigo-300"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Globe className="h-3 w-3" />
                外部 ({node.external_link_count})
              </button>
            </div>

            {activeLinkTab === "in" && (
              <div className="space-y-1">
                {inboundLinks.length > 0 ? (
                  inboundLinks.map(({ node: item, isBoilerplate }) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onNavigateToNode(item.id)}
                      className="group flex w-full items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-950/55 px-2.5 py-2.5 text-left transition hover:border-amber-500/40 hover:bg-slate-900 md:py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-medium text-slate-200 group-hover:text-amber-300">
                          {item.title || item.path}
                        </div>
                        <div className="truncate font-mono text-[10px] text-slate-500">
                          {item.path}
                        </div>
                      </div>
                      {isBoilerplate && (
                        <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[9px] text-slate-400">
                          共通ナビ
                        </span>
                      )}
                    </button>
                  ))
                ) : (
                  <div className="rounded-xl border border-slate-800/80 bg-slate-950/40 px-3 py-4 text-center text-xs text-slate-500">
                    リンク元ページはありません
                  </div>
                )}
              </div>
            )}

            {activeLinkTab === "out" && (
              <div className="space-y-1">
                {outboundLinks.length > 0 ? (
                  outboundLinks.map(({ node: item, isBoilerplate }) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onNavigateToNode(item.id)}
                      className="group flex w-full items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-950/55 px-2.5 py-2.5 text-left transition hover:border-cyan-500/40 hover:bg-slate-900 md:py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-medium text-slate-200 group-hover:text-cyan-300">
                          {item.title || item.path}
                        </div>
                        <div className="truncate font-mono text-[10px] text-slate-500">
                          {item.path}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {item.is_broken && (
                          <span className="rounded bg-rose-500/20 px-1.5 py-0.5 font-mono text-[9px] text-rose-300">
                            {item.status_code || "ERR"}
                          </span>
                        )}
                        {isBoilerplate && (
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] text-slate-400">
                            共通ナビ
                          </span>
                        )}
                      </div>
                    </button>
                  ))
                ) : (
                  <div className="rounded-xl border border-slate-800/80 bg-slate-950/40 px-3 py-4 text-center text-xs text-slate-500">
                    内部リンク先ページはありません
                  </div>
                )}
              </div>
            )}

            {activeLinkTab === "ext" && (
              <div className="space-y-1">
                {node.external_links.length > 0 ? (
                  <>
                    {node.external_links.map((extUrl) => (
                      <a
                        key={extUrl}
                        href={extUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-950/55 px-2.5 py-2.5 text-xs text-slate-300 transition hover:border-indigo-500/40 hover:bg-slate-900 hover:text-indigo-200 md:py-2"
                      >
                        <span className="truncate font-mono text-[11px]">
                          {extUrl}
                        </span>
                        <ExternalLink className="h-3 w-3 shrink-0 text-slate-500" />
                      </a>
                    ))}
                    {node.external_link_count > node.external_links.length && (
                      <div className="pt-1 text-center text-[10px] text-slate-500">
                        他 {node.external_link_count - node.external_links.length} 件の外部リンク
                      </div>
                    )}
                  </>
                ) : (
                  <div className="rounded-xl border border-slate-800/80 bg-slate-950/40 px-3 py-4 text-center text-xs text-slate-500">
                    外部リンクはありません
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </aside>
    </>
  );
}
