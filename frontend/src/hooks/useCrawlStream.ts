"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  CrawlProgress,
  CrawlRequest,
  CrawlResult,
  CrawlStatus,
  PageEdge,
  PageNode,
  SiteSummary,
  StopReason,
} from "@/types/graph";

const DEFAULT_API_BASE_URL = "http://localhost:8080";

function getApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  if (!configured) {
    return DEFAULT_API_BASE_URL;
  }
  return configured.replace(/\/+$/, "");
}

function buildPartialSummary(
  rootUrl: string,
  nodes: PageNode[],
  edges: PageEdge[],
  durationSec: number,
  options: {
    stopReason: StopReason;
    unvisitedQueueCount: number;
    excludedLocalePaths: boolean;
  }
): SiteSummary {
  const brokenPages: string[] = [];
  const redirectPages: string[] = [];
  const orphanPages: string[] = [];
  const titleMap = new Map<string, string[]>();
  const externalSet = new Set<string>();
  const contentInDeg = new Map<string, number>();
  let maxDepth = 0;

  for (const edge of edges) {
    if (!edge.is_boilerplate) {
      contentInDeg.set(edge.target, (contentInDeg.get(edge.target) ?? 0) + 1);
    }
  }

  for (const node of nodes) {
    if (node.depth > maxDepth) maxDepth = node.depth;
    if (node.is_broken) brokenPages.push(node.url);
    if (node.is_redirect) redirectPages.push(node.url);
    if (node.in_degree === 0 && node.id !== rootUrl) orphanPages.push(node.url);
    for (const ext of node.external_links) {
      externalSet.add(ext);
    }
    const trimmed = node.title.trim();
    if (trimmed) {
      const existing = titleMap.get(trimmed);
      if (existing) {
        existing.push(node.url);
      } else {
        titleMap.set(trimmed, [node.url]);
      }
    }
  }

  const contentOrphanPages = nodes
    .filter((n) => n.id !== rootUrl && (contentInDeg.get(n.id) ?? 0) === 0)
    .map((n) => n.url);

  const duplicateTitles: Record<string, string[]> = {};
  for (const [title, urls] of titleMap.entries()) {
    if (urls.length >= 2) {
      duplicateTitles[title] = urls;
    }
  }

  const topLinkedPages = [...nodes]
    .sort((a, b) => b.in_degree - a.in_degree || a.depth - b.depth)
    .slice(0, 10)
    .map((n) => ({ url: n.url, in_degree: n.in_degree }));

  const boilerplateCount = edges.filter((e) => e.is_boilerplate).length;

  return {
    total_pages: nodes.length,
    total_internal_links: edges.length,
    boilerplate_link_count: boilerplateCount,
    max_depth_reached: maxDepth,
    broken_pages: brokenPages,
    redirect_pages: redirectPages,
    orphan_pages: orphanPages,
    content_orphan_pages: contentOrphanPages,
    duplicate_titles: duplicateTitles,
    top_linked_pages: topLinkedPages,
    crawl_duration_sec: Math.round(durationSec * 100) / 100,
    stop_reason: options.stopReason,
    unvisited_queue_count: options.unvisitedQueueCount,
    skipped_external_link_count: externalSet.size,
    skipped_locale_link_count: 0,
    excluded_locale_paths: options.excludedLocalePaths,
  };
}

export interface UseCrawlStreamReturn {
  status: CrawlStatus;
  rootUrl: string | null;
  nodes: PageNode[];
  edges: PageEdge[];
  summary: SiteSummary | null;
  progress: CrawlProgress | null;
  error: string | null;
  crawlResult: CrawlResult | null;
  completionNonce: number;
  startCrawl: (request: CrawlRequest) => Promise<void>;
  stopCrawl: () => void;
  resetCrawl: () => void;
  dismissError: () => void;
}

export function useCrawlStream(): UseCrawlStreamReturn {
  const [status, setStatus] = useState<CrawlStatus>("idle");
  const [rootUrl, setRootUrl] = useState<string | null>(null);
  const [nodes, setNodes] = useState<PageNode[]>([]);
  const [edges, setEdges] = useState<PageEdge[]>([]);
  const [summary, setSummary] = useState<SiteSummary | null>(null);
  const [progress, setProgress] = useState<CrawlProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [crawlResult, setCrawlResult] = useState<CrawlResult | null>(null);
  const [completionNonce, setCompletionNonce] = useState(0);

  const abortRef = useRef<AbortController | null>(null);
  const startedAtRef = useRef<number>(0);
  const liveNodesRef = useRef<Map<string, PageNode>>(new Map());
  const liveEdgesRef = useRef<Map<string, PageEdge>>(new Map());
  const rootUrlRef = useRef<string | null>(null);
  const latestProgressRef = useRef<CrawlProgress | null>(null);
  const excludeLocaleRef = useRef<boolean>(false);
  const hadNodesBeforeRunRef = useRef<boolean>(false);
  const replacedPreviousDataRef = useRef<boolean>(false);

  const finalizePartialState = useCallback((stopReason: StopReason) => {
    const nodeList = Array.from(liveNodesRef.current.values());
    const edgeList = Array.from(liveEdgesRef.current.values());
    if (nodeList.length === 0) {
      return;
    }

    const inDeg = new Map<string, number>();
    const outDeg = new Map<string, number>();
    for (const edge of edgeList) {
      outDeg.set(edge.source, (outDeg.get(edge.source) ?? 0) + 1);
      inDeg.set(edge.target, (inDeg.get(edge.target) ?? 0) + 1);
    }

    const recomputedNodes = nodeList.map((n) => ({
      ...n,
      in_degree: inDeg.get(n.id) ?? n.in_degree,
      out_degree: outDeg.get(n.id) ?? n.out_degree,
    }));

    const effectiveRoot = rootUrlRef.current ?? recomputedNodes[0].id;
    const durationSec = Math.max(0, (performance.now() - startedAtRef.current) / 1000);
    const partialSummary = buildPartialSummary(
      effectiveRoot,
      recomputedNodes,
      edgeList,
      durationSec,
      {
        stopReason,
        unvisitedQueueCount: latestProgressRef.current?.queued ?? 0,
        excludedLocalePaths: excludeLocaleRef.current,
      }
    );

    setNodes(recomputedNodes);
    setEdges(edgeList);
    setSummary(partialSummary);
    setCrawlResult({
      root_url: effectiveRoot,
      nodes: recomputedNodes,
      edges: edgeList,
      summary: partialSummary,
    });
    setCompletionNonce((n) => n + 1);
  }, []);

  const stopCrawl = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setStatus((prev) => {
      if (prev === "crawling") {
        if (replacedPreviousDataRef.current) {
          finalizePartialState("stopped");
          return "stopped";
        }
        // Stopped before any new data arrived: preserve previous completed view cleanly
        return hadNodesBeforeRunRef.current ? "completed" : "idle";
      }
      return prev;
    });
  }, [finalizePartialState]);

  const resetCrawl = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    liveNodesRef.current.clear();
    liveEdgesRef.current.clear();
    rootUrlRef.current = null;
    latestProgressRef.current = null;
    setStatus("idle");
    setRootUrl(null);
    setNodes([]);
    setEdges([]);
    setSummary(null);
    setProgress(null);
    setError(null);
    setCrawlResult(null);
  }, []);

  const dismissError = useCallback(() => {
    setError(null);
  }, []);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const startCrawl = useCallback(async (request: CrawlRequest) => {
    if (abortRef.current) {
      abortRef.current.abort();
    }

    const trimmedUrl = request.url.trim();
    if (!trimmedUrl) {
      setError("URLを入力してください（例: https://example.com）。");
      setStatus((prev) => (prev === "idle" ? "error" : prev));
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    startedAtRef.current = performance.now();
    excludeLocaleRef.current = Boolean(request.exclude_locale_paths);
    hadNodesBeforeRunRef.current = liveNodesRef.current.size > 0;
    replacedPreviousDataRef.current = false;

    // Keep previous nodes/edges/summary intact until the new stream actually emits its first node
    setStatus("crawling");
    setError(null);
    const initialProgress: CrawlProgress = {
      crawled: 0,
      queued: 1,
      max_pages: request.max_pages,
      current_url: trimmedUrl,
      current_path: "接続確認中...",
    };
    latestProgressRef.current = initialProgress;
    setProgress(initialProgress);

    const params = new URLSearchParams({
      url: trimmedUrl,
      max_pages: String(request.max_pages),
      max_depth: String(request.max_depth),
      exclude_locale_paths: request.exclude_locale_paths ? "true" : "false",
    });

    const endpoint = `${getApiBaseUrl()}/api/crawl/stream?${params.toString()}`;

    try {
      const response = await fetch(endpoint, {
        method: "GET",
        headers: { Accept: "text/event-stream" },
        signal: controller.signal,
      });

      if (!response.ok) {
        let message = `クロールを開始できませんでした (HTTP ${response.status})`;
        try {
          const body = (await response.json()) as { detail?: string };
          if (body.detail) {
            message = body.detail;
          }
        } catch {
          // Fallback to generic message
        }
        setError(message);
        setProgress(null);
        setStatus(hadNodesBeforeRunRef.current ? "completed" : "error");
        abortRef.current = null;
        return;
      }

      if (!response.body) {
        setError("ストリームレスポンスを受信できませんでした。");
        setProgress(null);
        setStatus(hadNodesBeforeRunRef.current ? "completed" : "error");
        abortRef.current = null;
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";
      let receivedComplete = false;

      const ensureFreshBuffers = () => {
        if (!replacedPreviousDataRef.current) {
          replacedPreviousDataRef.current = true;
          liveNodesRef.current.clear();
          liveEdgesRef.current.clear();
          rootUrlRef.current = null;
          setRootUrl(null);
          setNodes([]);
          setEdges([]);
          setSummary(null);
          setCrawlResult(null);
        }
      };

      const processEventBlock = (block: string) => {
        if (!block.trim()) return;
        let eventName = "message";
        const dataLines: string[] = [];

        for (const line of block.split(/\r?\n/)) {
          if (line.startsWith("event:")) {
            eventName = line.slice(6).trim();
          } else if (line.startsWith("data:")) {
            dataLines.push(line.slice(5).trimStart());
          }
        }

        if (dataLines.length === 0) return;
        const rawData = dataLines.join("\n");

        let parsed: unknown;
        try {
          parsed = JSON.parse(rawData);
        } catch {
          return;
        }

        if (eventName === "node") {
          ensureFreshBuffers();
          const node = parsed as PageNode;
          if (!rootUrlRef.current && node.depth === 0) {
            rootUrlRef.current = node.id;
            setRootUrl(node.id);
          }
          liveNodesRef.current.set(node.id, node);
          setNodes(Array.from(liveNodesRef.current.values()));
        } else if (eventName === "edge") {
          ensureFreshBuffers();
          const edge = parsed as PageEdge;
          const key = `${edge.source}->${edge.target}`;
          if (!liveEdgesRef.current.has(key)) {
            liveEdgesRef.current.set(key, edge);
            const targetNode = liveNodesRef.current.get(edge.target);
            if (targetNode) {
              liveNodesRef.current.set(edge.target, {
                ...targetNode,
                in_degree: targetNode.in_degree + 1,
              });
              setNodes(Array.from(liveNodesRef.current.values()));
            }
            setEdges(Array.from(liveEdgesRef.current.values()));
          }
        } else if (eventName === "progress") {
          const prog = parsed as CrawlProgress;
          latestProgressRef.current = prog;
          setProgress(prog);
        } else if (eventName === "complete") {
          const result = parsed as CrawlResult;
          receivedComplete = true;
          replacedPreviousDataRef.current = true;
          rootUrlRef.current = result.root_url;
          liveNodesRef.current = new Map(result.nodes.map((n) => [n.id, n]));
          liveEdgesRef.current = new Map(
            result.edges.map((e) => [`${e.source}->${e.target}`, e])
          );
          setRootUrl(result.root_url);
          setNodes(result.nodes);
          setEdges(result.edges);
          setSummary(result.summary);
          setCrawlResult(result);
          const finalProg: CrawlProgress = {
            crawled: result.nodes.length,
            queued: 0,
            max_pages: request.max_pages,
          };
          latestProgressRef.current = finalProg;
          setProgress(finalProg);
          setStatus("completed");
          setCompletionNonce((n) => n + 1);
        } else if (eventName === "error") {
          const errPayload = parsed as { message?: string };
          setError(errPayload.message ?? "クロール中にエラーが発生しました。");
          setProgress(null);
          setStatus(hadNodesBeforeRunRef.current && !replacedPreviousDataRef.current ? "completed" : "error");
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const parts = buffer.split(/\r?\n\r?\n/);
        buffer = parts.pop() ?? "";
        for (const block of parts) {
          processEventBlock(block);
        }
      }

      if (buffer.trim()) {
        processEventBlock(buffer);
      }

      if (!receivedComplete && !controller.signal.aborted) {
        if (replacedPreviousDataRef.current) {
          finalizePartialState("completed");
        }
        setStatus((prev) => (prev === "error" ? "error" : "completed"));
      }
    } catch (err) {
      if (controller.signal.aborted) {
        return;
      }
      const message =
        err instanceof Error && err.message
          ? "バックエンドAPIに接続できませんでした。ネットワーク状態を確認して再度お試しください。"
          : "サーバーに接続できませんでした。";
      setError(message);
      setProgress(null);
      setStatus(hadNodesBeforeRunRef.current && !replacedPreviousDataRef.current ? "completed" : "error");
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
    }
  }, [finalizePartialState]);

  return {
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
    resetCrawl,
    dismissError,
  };
}
