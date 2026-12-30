from __future__ import annotations

from collections import defaultdict

from app.models import CrawlResult, PageEdge, PageNode, SiteSummary, TopLinkedPage


def analyze_crawl(
    root_url: str,
    nodes_map: dict[str, PageNode],
    raw_edges: set[tuple[str, str]],
    landmark_only_edges: set[tuple[str, str]],
    crawl_duration_sec: float,
) -> CrawlResult:
    """Compute degrees, detect boilerplate navigation edges, and build SiteSummary."""
    valid_ids = set(nodes_map.keys())

    # Keep only edges connecting discovered nodes (exclude self-loops)
    filtered_edge_pairs = sorted(
        (src, tgt)
        for src, tgt in raw_edges
        if src in valid_ids and tgt in valid_ids and src != tgt
    )

    in_degrees: dict[str, int] = defaultdict(int)
    out_degrees: dict[str, int] = defaultdict(int)

    for src, tgt in filtered_edge_pairs:
        out_degrees[src] += 1
        in_degrees[tgt] += 1

    # Update node degrees cleanly on copies so callers' state isn't mutated unexpectedly
    finalized_nodes: list[PageNode] = []
    for node_id, node in nodes_map.items():
        updated = node.model_copy(
            update={
                "in_degree": in_degrees.get(node_id, 0),
                "out_degree": out_degrees.get(node_id, 0),
            }
        )
        finalized_nodes.append(updated)

    # Sort deterministically: root first, then by depth, then by URL
    finalized_nodes.sort(key=lambda n: (0 if n.id == root_url else 1, n.depth, n.url))

    # Count successful (2xx) pages for statistical boilerplate detection
    ok_page_count = sum(1 for n in finalized_nodes if 200 <= n.status_code < 300)

    edges: list[PageEdge] = []
    for src, tgt in filtered_edge_pairs:
        is_stat_boilerplate = (
            ok_page_count >= 5
            and tgt != root_url
            and (in_degrees.get(tgt, 0) / ok_page_count) >= 0.7
        )
        is_landmark_boilerplate = (src, tgt) in landmark_only_edges
        edges.append(
            PageEdge(
                source=src,
                target=tgt,
                is_boilerplate=is_stat_boilerplate or is_landmark_boilerplate,
            )
        )

    broken_pages = [n.url for n in finalized_nodes if n.is_broken]
    redirect_pages = [n.url for n in finalized_nodes if n.is_redirect]
    orphan_pages = [
        n.url for n in finalized_nodes if n.in_degree == 0 and n.id != root_url
    ]

    title_groups: dict[str, list[str]] = defaultdict(list)
    for node in finalized_nodes:
        cleaned_title = node.title.strip()
        if cleaned_title:
            title_groups[cleaned_title].append(node.url)
    duplicate_titles = {
        title: urls for title, urls in title_groups.items() if len(urls) >= 2
    }

    top_linked = sorted(
        finalized_nodes,
        key=lambda n: (-n.in_degree, n.depth, n.url),
    )[:10]
    top_linked_pages = [
        TopLinkedPage(url=n.url, in_degree=n.in_degree) for n in top_linked
    ]

    boilerplate_link_count = sum(1 for e in edges if e.is_boilerplate)
    max_depth_reached = max((n.depth for n in finalized_nodes), default=0)

    summary = SiteSummary(
        total_pages=len(finalized_nodes),
        total_internal_links=len(edges),
        boilerplate_link_count=boilerplate_link_count,
        max_depth_reached=max_depth_reached,
        broken_pages=broken_pages,
        redirect_pages=redirect_pages,
        orphan_pages=orphan_pages,
        duplicate_titles=duplicate_titles,
        top_linked_pages=top_linked_pages,
        crawl_duration_sec=round(max(crawl_duration_sec, 0.0), 2),
    )

    return CrawlResult(
        root_url=root_url,
        nodes=finalized_nodes,
        edges=edges,
        summary=summary,
    )
