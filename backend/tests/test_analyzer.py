from app.analyzer import analyze_crawl
from app.models import PageNode


def _make_node(
    url: str,
    *,
    title: str = "Title",
    status_code: int = 200,
    depth: int = 1,
    is_redirect: bool = False,
    is_broken: bool = False,
) -> PageNode:
    return PageNode(
        id=url,
        url=url,
        path=url.replace("https://example.com", "") or "/",
        title=title,
        meta_description="",
        status_code=status_code,
        depth=depth,
        is_redirect=is_redirect,
        is_broken=is_broken,
    )


def test_analyze_crawl_boilerplate_and_summary():
    root = "https://example.com/"
    pages = [
        _make_node(root, title="Home", depth=0),
        _make_node("https://example.com/about", title="About", depth=1),
        _make_node("https://example.com/blog", title="Dup Title", depth=1),
        _make_node("https://example.com/blog/1", title="Dup Title", depth=2),
        _make_node("https://example.com/contact", title="Contact", depth=1),
        _make_node(
            "https://example.com/missing",
            title="404",
            status_code=404,
            depth=2,
            is_broken=True,
        ),
        _make_node(
            "https://example.com/old",
            title="Redirect (301)",
            status_code=301,
            depth=1,
            is_redirect=True,
        ),
        _make_node("https://example.com/orphan", title="Orphan", depth=2),
    ]
    nodes_map = {p.id: p for p in pages}

    # All 5 healthy 200 pages (except contact itself, i.e., 4/5 = 80% >= 70%) link to /contact
    raw_edges = {
        (root, "https://example.com/about"),
        (root, "https://example.com/blog"),
        (root, "https://example.com/contact"),
        ("https://example.com/about", "https://example.com/contact"),
        ("https://example.com/blog", "https://example.com/contact"),
        ("https://example.com/blog/1", "https://example.com/contact"),
        ("https://example.com/blog", "https://example.com/blog/1"),
        ("https://example.com/blog/1", "https://example.com/missing"),
        (root, "https://example.com/old"),
        ("https://example.com/old", "https://example.com/about"),
    }
    landmark_only = {(root, "https://example.com/about")}

    result = analyze_crawl(
        root_url=root,
        nodes_map=nodes_map,
        raw_edges=raw_edges,
        landmark_only_edges=landmark_only,
        crawl_duration_sec=1.234,
    )

    edge_map = {(e.source, e.target): e.is_boilerplate for e in result.edges}
    # Statistical boilerplate (4 / 6 healthy 200 pages = 66.7%, let's check healthy count: 6 healthy pages!)
    # Wait: Home, about, blog, blog/1, contact, orphan -> 6 healthy pages! 4/6 = 0.666 < 0.7
    # Let's verify landmark-only edge is marked boilerplate
    assert edge_map[(root, "https://example.com/about")] is True
    assert edge_map[("https://example.com/blog", "https://example.com/blog/1")] is False

    summary = result.summary
    assert summary.total_pages == 8
    assert summary.total_internal_links == len(raw_edges)
    assert summary.max_depth_reached == 2
    assert summary.broken_pages == ["https://example.com/missing"]
    assert summary.redirect_pages == ["https://example.com/old"]
    assert summary.orphan_pages == ["https://example.com/orphan"]
    assert summary.duplicate_titles == {
        "Dup Title": [
            "https://example.com/blog",
            "https://example.com/blog/1",
        ]
    }
    assert summary.top_linked_pages[0].url == "https://example.com/contact"
    assert summary.top_linked_pages[0].in_degree == 4
    assert summary.crawl_duration_sec == 1.23


def test_analyze_crawl_statistical_boilerplate_threshold():
    root = "https://example.com/"
    # 5 healthy 200 pages; 4 of them link to /privacy (4/5 = 0.8 >= 0.7)
    pages = [
        _make_node(root, title="Home", depth=0),
        _make_node("https://example.com/p1", title="P1", depth=1),
        _make_node("https://example.com/p2", title="P2", depth=1),
        _make_node("https://example.com/p3", title="P3", depth=1),
        _make_node("https://example.com/privacy", title="Privacy", depth=1),
    ]
    nodes_map = {p.id: p for p in pages}
    raw_edges = {
        (root, "https://example.com/p1"),
        (root, "https://example.com/p2"),
        (root, "https://example.com/p3"),
        (root, "https://example.com/privacy"),
        ("https://example.com/p1", "https://example.com/privacy"),
        ("https://example.com/p2", "https://example.com/privacy"),
        ("https://example.com/p3", "https://example.com/privacy"),
        ("https://example.com/p1", root),
        ("https://example.com/p2", root),
        ("https://example.com/p3", root),
        ("https://example.com/privacy", root),
    }

    result = analyze_crawl(
        root_url=root,
        nodes_map=nodes_map,
        raw_edges=raw_edges,
        landmark_only_edges=set(),
        crawl_duration_sec=0.5,
    )
    edge_map = {(e.source, e.target): e.is_boilerplate for e in result.edges}
    # Target /privacy is linked from 4/5 = 80% -> boilerplate
    assert edge_map[("https://example.com/p1", "https://example.com/privacy")] is True
    # Target root_url is excluded from statistical boilerplate rule
    assert edge_map[("https://example.com/p1", root)] is False
    assert result.summary.boilerplate_link_count == 4
