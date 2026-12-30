"use client";

import { useEffect } from "react";
import {
  BarChart3,
  Compass,
  Download,
  EyeOff,
  Monitor,
  ShieldCheck,
  Smartphone,
  X,
} from "lucide-react";

interface HelpModalProps {
  open: boolean;
  onClose: () => void;
}

const NODE_COLORS = [
  { color: "#F59E0B", label: "起点 (階層 0)", desc: "クロールを開始したトップページ" },
  { color: "#06B6D4", label: "階層 1", desc: "起点から1クリックで到達" },
  { color: "#6366F1", label: "階層 2", desc: "起点から2クリックで到達" },
  { color: "#A855F7", label: "階層 3+", desc: "深い階層にあるページ" },
  { color: "#EF4444", label: "エラー", desc: "404/5xx やタイムアウト等のリンク切れ" },
];

export default function HelpModal({ open, onClose }: HelpModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="help-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-[#1F2937] bg-[#111827] shadow-2xl sm:rounded-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/30">
              <Compass className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="help-modal-title"
                className="text-sm font-semibold text-slate-100 sm:text-base"
              >
                Web Archaeologist の使い方
              </h2>
              <p className="text-[11px] text-slate-400">
                Webサイトの内部構造をリアルタイムに発掘・分析するガイド
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="使い方ガイドを閉じる"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="dark-scrollbar flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {/* 3-step guide */}
          <section>
            <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-amber-400">
              基本の3ステップ
            </h3>
            <div className="grid gap-2.5 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                <div className="mb-1 inline-flex h-5 w-5 items-center justify-center rounded-md bg-amber-500/20 font-mono text-[11px] font-bold text-amber-300">
                  1
                </div>
                <div className="text-xs font-semibold text-slate-100">
                  URLを入力して発掘
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                  調べたいサイトのURLと最大ページ数・階層を選び「発掘開始」を押します。途中停止も可能です。
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                <div className="mb-1 inline-flex h-5 w-5 items-center justify-center rounded-md bg-cyan-500/20 font-mono text-[11px] font-bold text-cyan-300">
                  2
                </div>
                <div className="text-xs font-semibold text-slate-100">
                  グラフを探索
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                  ノード（ページ）をタップ/クリックすると見出し構造やリンク元・リンク先を確認でき、リンクから該当ノードへ移動できます。
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                <div className="mb-1 inline-flex h-5 w-5 items-center justify-center rounded-md bg-indigo-500/20 font-mono text-[11px] font-bold text-indigo-300">
                  3
                </div>
                <div className="text-xs font-semibold text-slate-100">
                  分析・エクスポート
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                  「分析レポート」でリンク切れ・孤立ページ・重複タイトルを一括点検し、JSON/CSVで保存できます。
                </p>
              </div>
            </div>
          </section>

          {/* Reading the graph */}
          <section>
            <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-cyan-400">
              ネットワークグラフの見方
            </h3>
            <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
              <div className="grid gap-2 sm:grid-cols-2">
                {NODE_COLORS.map((item) => (
                  <div key={item.label} className="flex items-start gap-2">
                    <span
                      className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: item.color }}
                    />
                    <div className="text-[11px]">
                      <span className="font-semibold text-slate-200">{item.label}</span>
                      <span className="ml-1.5 text-slate-400">{item.desc}</span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="border-t border-slate-800/80 pt-2.5 text-[11px] leading-relaxed text-slate-300">
                <p>
                  <strong className="text-slate-100">・円の大きさ：</strong>
                  サイト内の他ページからリンクされている数（被内部リンク数）が多い重要なページほど大きく描画されます。
                </p>
                <p className="mt-1">
                  <strong className="text-slate-100">・共通ナビ非表示トグル（デフォルトON）：</strong>
                  <EyeOff className="mx-1 inline h-3 w-3 text-amber-400" />
                  ヘッダーやフッターなど全ページ共通のリンクを隠すことで、グラフの「毛玉化」を防ぎ本来の記事・構造を見やすくします。
                </p>
              </div>
            </div>
          </section>

          {/* PC vs Mobile Controls */}
          <section>
            <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-indigo-400">
              操作方法
            </h3>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                  <Monitor className="h-3.5 w-3.5 text-cyan-400" />
                  PC（マウス）
                </div>
                <ul className="space-y-1 text-[11px] text-slate-400">
                  <li>・背景ドラッグ：グラフ全体を移動（パン）</li>
                  <li>・ホイール：ズームイン / ズームアウト</li>
                  <li>・ノードホバー：接続するリンクのみ強調表示</li>
                  <li>・ノードクリック：右パネルにページ詳細を表示</li>
                </ul>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                  <Smartphone className="h-3.5 w-3.5 text-amber-400" />
                  スマートフォン（タッチ）
                </div>
                <ul className="space-y-1 text-[11px] text-slate-400">
                  <li>・1本指ドラッグ：グラフ移動 / ノード位置調整</li>
                  <li>・2本指ピンチ：拡大・縮小（右上ボタンも利用可）</li>
                  <li>・ノードタップ：画面下からページ詳細シート表示</li>
                  <li>・左下「探索・フィルタ」ボタン：検索・共通ナビ切替</li>
                </ul>
              </div>
            </div>
          </section>

          {/* Action badges & safety limits */}
          <section className="grid gap-2.5 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3 text-[11px] text-slate-400">
              <div className="mb-1 flex items-center gap-1.5 font-semibold text-slate-200">
                <BarChart3 className="h-3.5 w-3.5 text-cyan-400" />
                分析レポート & <Download className="h-3 w-3 text-amber-400" /> エクスポート
              </div>
              <p className="leading-relaxed">
                レポート内のURLを押すと対象ノードへ自動移動します。データはサーバーに保存されず、JSON/CSVでローカル保存できます。
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3 text-[11px] text-slate-400">
              <div className="mb-1 flex items-center gap-1.5 font-semibold text-slate-200">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                安全設計・クロール制限
              </div>
              <p className="leading-relaxed">
                最大100ページ・同時接続5・全体45秒の上限で動作します。プライベートIPやローカル環境へのアクセスはSSRF対策でブロックされます。
              </p>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="flex justify-end border-t border-slate-800 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}
