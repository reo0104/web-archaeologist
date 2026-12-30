"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  Download,
  FileJson,
  FileSpreadsheet,
  Image as ImageIcon,
  Link2,
} from "lucide-react";
import type { CrawlResult, PageNode } from "@/types/graph";

interface ExportButtonProps {
  crawlResult: CrawlResult | null;
  disabled?: boolean;
  onExportPng?: () => string | null;
  onCopyShareUrl?: () => Promise<boolean>;
}

function buildFilenamePrefix(rootUrl: string): string {
  try {
    const host = new URL(rootUrl).hostname.replace(/[^a-zA-Z0-9.-]/g, "_");
    const stamp = new Date().toISOString().slice(0, 10);
    return `web-archaeologist-${host}-${stamp}`;
  } catch {
    return `web-archaeologist-${new Date().toISOString().slice(0, 10)}`;
  }
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildCsvContent(nodes: PageNode[]): string {
  const headers = [
    "id",
    "url",
    "path",
    "title",
    "status_code",
    "depth",
    "in_degree",
    "out_degree",
    "external_link_count",
    "is_redirect",
    "is_broken",
    "canonical_url",
    "meta_description",
    "headings_count",
  ];

  const rows = nodes.map((node) =>
    [
      node.id,
      node.url,
      node.path,
      node.title,
      node.status_code,
      node.depth,
      node.in_degree,
      node.out_degree,
      node.external_link_count,
      node.is_redirect,
      node.is_broken,
      node.canonical_url ?? "",
      node.meta_description,
      node.headings.length,
    ]
      .map(escapeCsvCell)
      .join(",")
  );

  // Prefix UTF-8 BOM so Excel opens Japanese titles without mojibake
  return `\uFEFF${headers.join(",")}\r\n${rows.join("\r\n")}\r\n`;
}

function triggerDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function triggerDataUrlDownload(dataUrl: string, filename: string) {
  const anchor = document.createElement("a");
  anchor.href = dataUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export default function ExportButton({
  crawlResult,
  disabled,
  onExportPng,
  onCopyShareUrl,
}: ExportButtonProps) {
  const [open, setOpen] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const isDisabled = disabled || !crawlResult || crawlResult.nodes.length === 0;

  useEffect(() => {
    if (!open) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const handleExportJson = () => {
    if (!crawlResult) return;
    const prefix = buildFilenamePrefix(crawlResult.root_url);
    const json = JSON.stringify(crawlResult, null, 2);
    triggerDownload(json, `${prefix}.json`, "application/json;charset=utf-8");
    setOpen(false);
  };

  const handleExportCsv = () => {
    if (!crawlResult) return;
    const prefix = buildFilenamePrefix(crawlResult.root_url);
    const csv = buildCsvContent(crawlResult.nodes);
    triggerDownload(csv, `${prefix}.csv`, "text/csv;charset=utf-8");
    setOpen(false);
  };

  const handleExportPng = () => {
    if (!crawlResult || !onExportPng) return;
    const dataUrl = onExportPng();
    if (!dataUrl) return;
    const prefix = buildFilenamePrefix(crawlResult.root_url);
    triggerDataUrlDownload(dataUrl, `${prefix}.png`);
    setOpen(false);
  };

  const handleCopyShare = async () => {
    if (!onCopyShareUrl) return;
    const ok = await onCopyShareUrl();
    if (ok) {
      setCopiedShare(true);
      setTimeout(() => {
        setCopiedShare(false);
        setOpen(false);
      }, 900);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        disabled={isDisabled}
        onClick={() => setOpen((prev) => !prev)}
        title="保存・共有（PNG / JSON / CSV / 共有リンク）"
        aria-label="保存・共有メニューを開く"
        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-45 sm:px-3"
      >
        <Download className="h-3.5 w-3.5 text-slate-400" />
        <span className="hidden sm:inline">保存・共有</span>
        <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
      </button>

      {open && !isDisabled && (
        <div className="absolute right-0 z-40 mt-1.5 w-56 overflow-hidden rounded-xl border border-slate-700/90 bg-[#111827]/95 p-1 shadow-2xl backdrop-blur-md">
          {onExportPng && (
            <button
              type="button"
              onClick={handleExportPng}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-slate-200 transition hover:bg-slate-800 hover:text-white"
            >
              <ImageIcon className="h-4 w-4 shrink-0 text-emerald-400" />
              <div>
                <div className="font-medium">PNG画像 (.png)</div>
                <div className="text-[10px] text-slate-400">
                  現在のグラフを画像保存
                </div>
              </div>
            </button>
          )}
          {onCopyShareUrl && (
            <button
              type="button"
              onClick={() => void handleCopyShare()}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-slate-200 transition hover:bg-slate-800 hover:text-white"
            >
              {copiedShare ? (
                <Check className="h-4 w-4 shrink-0 text-emerald-400" />
              ) : (
                <Link2 className="h-4 w-4 shrink-0 text-indigo-400" />
              )}
              <div>
                <div className="font-medium">
                  {copiedShare ? "リンクをコピーしました" : "共有リンクをコピー"}
                </div>
                <div className="text-[10px] text-slate-400">
                  同じ条件で自動発掘するURL
                </div>
              </div>
            </button>
          )}
          <div className="my-1 h-px bg-slate-800" />
          <button
            type="button"
            onClick={handleExportJson}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-slate-200 transition hover:bg-slate-800 hover:text-white"
          >
            <FileJson className="h-4 w-4 shrink-0 text-amber-400" />
            <div>
              <div className="font-medium">JSON形式 (.json)</div>
              <div className="text-[10px] text-slate-400">
                CrawlResult 全構造データ
              </div>
            </div>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-slate-200 transition hover:bg-slate-800 hover:text-white"
          >
            <FileSpreadsheet className="h-4 w-4 shrink-0 text-cyan-400" />
            <div>
              <div className="font-medium">CSV形式 (.csv)</div>
              <div className="text-[10px] text-slate-400">
                ページ一覧（Excel対応）
              </div>
            </div>
          </button>
        </div>
      )}
    </div>
  );
}
