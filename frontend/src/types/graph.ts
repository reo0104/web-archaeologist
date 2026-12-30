// Shared data contract with backend/app/models.py

export type StopReason = "completed" | "max_pages_reached" | "timeout" | "stopped";

export interface CrawlRequest {
  url: string;
  max_pages: number; // Default: 50, hard limit: 100
  max_depth: number; // Default: 3,  hard limit: 5
  exclude_locale_paths?: boolean;
}

export interface HeadingItem {
  level: number; // 1-6 (H1-H6)
  text: string;
}

export interface PageNode {
  id: string; // Normalized URL (unique key)
  url: string;
  path: string; // Display path (e.g., "/about", "/")
  title: string;
  meta_description: string;
  status_code: number; // 200, 301, 404, 0 (timeout/connection error)
  depth: number; // Shortest hop distance from root URL (0+)
  canonical_url: string | null;
  headings: HeadingItem[];
  in_degree: number; // Internal incoming links within crawled pages
  out_degree: number; // Internal outgoing links within crawled pages
  external_link_count: number;
  external_links: string[]; // Up to 20 external links
  is_redirect: boolean;
  is_broken: boolean; // status_code >= 400 || status_code === 0
}

export interface PageEdge {
  source: string; // Source PageNode.id
  target: string; // Target PageNode.id
  is_boilerplate: boolean; // Shared nav/header/footer link flag
}

export interface TopLinkedPage {
  url: string;
  in_degree: number;
}

export interface SiteSummary {
  total_pages: number;
  total_internal_links: number;
  boilerplate_link_count: number;
  max_depth_reached: number;
  broken_pages: string[];
  redirect_pages: string[];
  orphan_pages: string[];
  content_orphan_pages: string[];
  duplicate_titles: Record<string, string[]>;
  top_linked_pages: TopLinkedPage[];
  crawl_duration_sec: number;
  stop_reason: StopReason;
  unvisited_queue_count: number;
  skipped_external_link_count: number;
  skipped_locale_link_count: number;
  excluded_locale_paths: boolean;
}

export interface CrawlResult {
  root_url: string;
  nodes: PageNode[];
  edges: PageEdge[];
  summary: SiteSummary;
}

export type CrawlStatus = "idle" | "crawling" | "completed" | "stopped" | "error";

export interface CrawlProgress {
  crawled: number;
  queued: number;
  max_pages: number;
  current_url?: string;
  current_path?: string;
}

export type StatusFilter = "all" | "healthy" | "broken" | "redirect";
