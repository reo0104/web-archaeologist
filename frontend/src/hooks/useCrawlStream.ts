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
  durationSec: number
): SiteSummary {
  const brokenPages: string[] = [];
  const redirectPages: string[] = [];
  const orphanPages: string[] = [];
  const titleMap = new Map<string, string[]>();
  let maxDepth = 0;

  for (const node of nodes) {
    if (node.depth > maxDepth) maxDepth = node.depth;
    if (node.is_broken) brokenPages.push(node.url);
    if (node.is_redirect) redirectPages.push(node.url);
    if (node.in_degree === 0 && node.id !== rootUrl) orphanPages.push(node.url);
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
    duplicate_titles: duplicateTitles,
    top_linked_pages: topLinkedPages,
    crawl_duration_sec: Math.round(durationSec * 100) / 100,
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
  startCrawl: (request: CrawlRequest) => Promise<void>;
  stopCrawl: () => void;
  resetCrawl: () => void;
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

  const abortRef = useRef<AbortController | null>(null);
  const startedAtRef = useRef<number>(0);
  const liveNodesRef = useRef<Map<string, PageNode>>(new Map());
  const liveEdgesRef = useRef<Map<string, PageEdge>>(new Map());
  const rootUrlRef = useRef<string | null>(null);

  const finalizePartialState = useCallback(() => {
    const nodeList = Array.from(liveNodesRef.current.values());
    const edgeList = Array.from(liveEdgesRef.current.values());
    if (nodeList.length === 0) {
      return;
    }

    // Recompute degrees from collected edges so side panel & analytics remain accurate on manual stop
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
      durationSec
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
  }, []);

  const stopCrawl = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setStatus((prev) => {
      if (prev === "crawling") {
        finalizePartialState();
        return "stopped";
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
    setStatus("idle");
    setRootUrl(null);
    setNodes([]);
    setEdges([]);
    setSummary(null);
    setProgress(null);
    setError(null);
    setCrawlResult(null);
  }, []);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const startCrawl = useCallback(async (request: CrawlRequest) => {
    // Cancel any existing crawl first
    if (abortRef.current) {
      abortRef.current.abort();
    }

    const trimmedUrl = request.url.trim();
    if (!trimmedUrl) {
      setError("URLを入力してください。");
      setStatus("error");
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    startedAtRef.current = performance.now();
    liveNodesRef.current.clear();
    liveEdgesRef.current.clear();
    rootUrlRef.current = null;

    setStatus("crawling");
    setError(null);
    setRootUrl(null);
    setNodes([]);
    setEdges([]);
    setSummary(null);
    setCrawlResult(null);
    setProgress({ crawled: 0, queued: 1, max_pages: request.max_pages });

    const params = new URLSearchParams({
      url: trimmedUrl,
      max_pages: String(request.max_pages),
      max_depth: String(request.max_depth),
    });

    const endpoint = `${getApiBaseUrl()}/api/crawl/stream?${params.toString()}`;

    try {
      const response = await fetch(endpoint, {
        method: "GET",
        headers: { Accept: "text/event-stream" },
        signal: controller.signal,
      });

      if (!response.ok) {
        let message = `クロール開始に失敗しました (HTTP ${response.status})`;
        try {
          const body = (await response.json()) as { detail?: string };
          if (body.detail) {
            message = body.detail;
          }
        } catch {
          // Fallback to default message
        }
        setError(message);
        setStatus("error");
        abortRef.current = null;
        return;
      }

      if (!response.body) {
        setError("ストリームレスポンスを受信できませんでした。");
        setStatus("error");
        abortRef.current = null;
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";
      let receivedComplete = false;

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
          const node = parsed as PageNode;
          if (!rootUrlRef.current && node.depth === 0) {
            rootUrlRef.current = node.id;
            setRootUrl(node.id);
          }
          liveNodesRef.current.set(node.id, node);
          setNodes(Array.from(liveNodesRef.current.values()));
        } else if (eventName === "edge") {
          const edge = parsed as PageEdge;
          const key = `${edge.source}->${edge.target}`;
          if (!liveEdgesRef.current.has(key)) {
            liveEdgesRef.current.set(key, edge);
            // Increment live in_degree on target node for progressive node sizing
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
          setProgress(parsed as CrawlProgress);
        } else if (eventName === "complete") {
          const result = parsed as CrawlResult;
          receivedComplete = true;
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
          setProgress({
            crawled: result.nodes.length,
            queued: 0,
            max_pages: request.max_pages,
          });
          setStatus("completed");
        } else if (eventName === "error") {
          const errPayload = parsed as { message?: string };
          setError(errPayload.message ?? "クロール中にエラーが発生しました。");
          setStatus("error");
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        // SSE events are separated by blank lines (\n\n or \r\n\r\n)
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
        finalizePartialState();
        setStatus((prev) => (prev === "error" ? "error" : "completed"));
      }
    } catch (err) {
      if (controller.signal.aborted) {
        // User stopped the crawl explicitly
        return;
      }
      const message =
        err instanceof Error
          ? `サーバー接続エラー: ${err.message}`
          : "サーバーに接続できませんでした。";
      setError(message);
      setStatus("error");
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
    startCrawl,
    stopCrawl,
    resetCrawl,
  };
}
