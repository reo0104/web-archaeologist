import httpx
import pytest
from fastapi.testclient import TestClient

from app.crawler import crawl_site
from app.main import app
from app.security import SSRFError, normalize_url, validate_url_ssrf


@pytest.mark.asyncio
async def test_crawl_site_bfs_headings_redirects_and_ssrf_redirect_block():
    pages = {
        "https://site.test/": (
            200,
            {"content-type": "text/html; charset=utf-8"},
            """
            <html>
              <head>
                <title>Site Home</title>
                <meta name="description" content="Main landing page">
                <link rel="canonical" href="https://site.test/">
              </head>
              <body>
                <header><nav><a href="/about">About</a></nav></header>
                <main>
                  <h1>Welcome</h1>
                  <h2>Overview</h2>
                  <a href="/blog/?utm_source=nav#top">Blog</a>
                  <a href="/old-page">Old Page</a>
                  <a href="/ssrf-trap">Trap</a>
                  <a href="/logo.png">Image</a>
                  <a href="https://external.org/docs">External</a>
                </main>
              </body>
            </html>
            """,
        ),
        "https://site.test/about": (
            200,
            {"content-type": "text/html"},
            "<html><head><title>About Us</title></head><body><h1>About</h1><a href='/'>Home</a></body></html>",
        ),
        "https://site.test/blog": (
            200,
            {"content-type": "text/html"},
            "<html><head><title>Blog</title></head><body><h1>Blog</h1><a href='/missing'>Broken</a></body></html>",
        ),
        "https://site.test/old-page": (
            301,
            {"location": "/about"},
            "",
        ),
        "https://site.test/ssrf-trap": (
            302,
            {"location": "http://127.0.0.1/secret"},
            "",
        ),
        "https://site.test/missing": (
            404,
            {"content-type": "text/html"},
            "<html><head><title>Not Found</title></head><body><h1>404</h1></body></html>",
        ),
    }

    def handler(request: httpx.Request) -> httpx.Response:
        url_str = str(request.url)
        if url_str in pages:
            status, headers, body = pages[url_str]
            return httpx.Response(status_code=status, headers=headers, text=body)
        return httpx.Response(status_code=404, text="not found")

    async def mock_validator(raw_url: str) -> str:
        norm = normalize_url(raw_url)
        if norm and norm.startswith("https://site.test"):
            return norm
        # Delegate everything else (like 127.0.0.1) to real SSRF checker!
        return await validate_url_ssrf(raw_url)

    transport = httpx.MockTransport(handler)
    events: list[tuple[str, dict]] = []
    async for event_name, payload in crawl_site(
        url="https://site.test",
        max_pages=20,
        max_depth=3,
        transport=transport,
        ssrf_validator=mock_validator,
    ):
        events.append((event_name, payload))

    event_types = [e[0] for e in events]
    assert "node" in event_types
    assert "progress" in event_types
    assert event_types[-1] == "complete"

    result = events[-1][1]
    assert result["root_url"] == "https://site.test/"
    nodes_by_id = {n["id"]: n for n in result["nodes"]}

    # Root node assertions
    home = nodes_by_id["https://site.test/"]
    assert home["title"] == "Site Home"
    assert home["meta_description"] == "Main landing page"
    assert home["depth"] == 0
    assert home["headings"] == [
        {"level": 1, "text": "Welcome"},
        {"level": 2, "text": "Overview"},
    ]
    assert home["external_link_count"] == 1
    assert home["external_links"] == ["https://external.org/docs"]

    # Image asset excluded
    assert "https://site.test/logo.png" not in nodes_by_id

    # Redirect recorded properly
    old_page = nodes_by_id["https://site.test/old-page"]
    assert old_page["is_redirect"] is True
    assert old_page["status_code"] == 301

    # SSRF redirect trap blocked safely (marked broken, 127.0.0.1 never crawled)
    trap = nodes_by_id["https://site.test/ssrf-trap"]
    assert trap["is_broken"] is True
    assert "http://127.0.0.1/secret" not in nodes_by_id

    # 404 detected as broken
    missing = nodes_by_id["https://site.test/missing"]
    assert missing["is_broken"] is True
    assert missing["status_code"] == 404

    # Header/nav only link flagged as boilerplate
    edges_map = {(e["source"], e["target"]): e["is_boilerplate"] for e in result["edges"]}
    assert edges_map[("https://site.test/", "https://site.test/about")] is True
    assert edges_map[("https://site.test/", "https://site.test/blog")] is False


def test_api_health_and_ssrf_rejection():
    client = TestClient(app)

    res = client.get("/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}

    blocked = client.get(
        "/api/crawl/stream",
        params={"url": "http://127.0.0.1:8080/internal"},
    )
    assert blocked.status_code == 400
    assert "ブロック" in blocked.json()["detail"]

    invalid_scheme = client.get(
        "/api/crawl/stream",
        params={"url": "file:///etc/passwd"},
    )
    assert invalid_scheme.status_code == 400
    assert "URLの形式" in invalid_scheme.json()["detail"]

    malformed_host = client.get(
        "/api/crawl/stream",
        params={"url": "https://not-a-url"},
    )
    assert malformed_host.status_code == 400
    assert "URLの形式" in malformed_host.json()["detail"]


@pytest.mark.asyncio
async def test_crawl_follows_trailing_slash_canonical_redirect_and_resolves_relative_links():
    pages = {
        "https://docs.test/v3": (301, {"location": "/v3/"}, ""),
        "https://docs.test/v3/": (
            200,
            {"content-type": "text/html"},
            "<html><head><title>Docs v3</title></head><body><h1>Docs v3</h1><a href='guide.html'>Guide</a></body></html>",
        ),
        "https://docs.test/v3/guide.html": (
            200,
            {"content-type": "text/html"},
            "<html><head><title>Guide</title></head><body><h1>Guide</h1><a href='./'>Back</a></body></html>",
        ),
    }

    def handler(request: httpx.Request) -> httpx.Response:
        url_str = str(request.url)
        if url_str in pages:
            status, headers, body = pages[url_str]
            return httpx.Response(status_code=status, headers=headers, text=body)
        return httpx.Response(status_code=404, text="not found")

    async def mock_validator(raw_url: str) -> str:
        norm = normalize_url(raw_url)
        if norm and norm.startswith("https://docs.test"):
            return norm
        return await validate_url_ssrf(raw_url)

    transport = httpx.MockTransport(handler)
    events: list[tuple[str, dict]] = []
    async for event_name, payload in crawl_site(
        url="https://docs.test/v3/",
        max_pages=10,
        max_depth=2,
        transport=transport,
        ssrf_validator=mock_validator,
    ):
        events.append((event_name, payload))

    result = events[-1][1]
    nodes_by_id = {n["id"]: n for n in result["nodes"]}
    assert "https://docs.test/v3" in nodes_by_id
    assert "https://docs.test/v3/guide.html" in nodes_by_id
    assert nodes_by_id["https://docs.test/v3"]["status_code"] == 200
    assert nodes_by_id["https://docs.test/v3"]["title"] == "Docs v3"
    assert nodes_by_id["https://docs.test/v3/guide.html"]["depth"] == 1


@pytest.mark.asyncio
async def test_crawl_prioritizes_content_links_excludes_locales_and_reports_stop_reason():
    pages = {
        "https://docs.test/": (
            200,
            {"content-type": "text/html"},
            """
            <html>
              <head><title>Home</title></head>
              <body>
                <header>
                  <nav>
                    <a href="/ja/">Japanese</a>
                    <a href="/es/">Spanish</a>
                    <a href="/nav-only-1">Nav 1</a>
                    <a href="/nav-only-2">Nav 2</a>
                  </nav>
                </header>
                <main>
                  <a href="/tutorial">Tutorial</a>
                  <a href="/guide">Guide</a>
                  <a href="https://ext.example.org/a">Ext</a>
                </main>
              </body>
            </html>
            """,
        ),
        "https://docs.test/tutorial": (
            200,
            {"content-type": "text/html"},
            "<html><head><title>Tutorial</title></head><body><h1>Tutorial</h1></body></html>",
        ),
        "https://docs.test/guide": (
            200,
            {"content-type": "text/html"},
            "<html><head><title>Guide</title></head><body><h1>Guide</h1></body></html>",
        ),
        "https://docs.test/nav-only-1": (
            200,
            {"content-type": "text/html"},
            "<html><head><title>Nav 1</title></head><body><h1>Nav 1</h1></body></html>",
        ),
        "https://docs.test/nav-only-2": (
            200,
            {"content-type": "text/html"},
            "<html><head><title>Nav 2</title></head><body><h1>Nav 2</h1></body></html>",
        ),
    }

    def handler(request: httpx.Request) -> httpx.Response:
        url_str = str(request.url)
        if url_str in pages:
            status, headers, body = pages[url_str]
            return httpx.Response(status_code=status, headers=headers, text=body)
        return httpx.Response(status_code=404, text="not found")

    async def mock_validator(raw_url: str) -> str:
        norm = normalize_url(raw_url)
        if norm and norm.startswith("https://docs.test"):
            return norm
        return await validate_url_ssrf(raw_url)

    transport = httpx.MockTransport(handler)
    events: list[tuple[str, dict]] = []
    async for event_name, payload in crawl_site(
        url="https://docs.test/",
        max_pages=3,
        max_depth=2,
        exclude_locale_paths=True,
        concurrency=1,
        transport=transport,
        ssrf_validator=mock_validator,
    ):
        events.append((event_name, payload))

    result = events[-1][1]
    node_ids = {n["id"] for n in result["nodes"]}
    # Body links (/tutorial, /guide) must be crawled ahead of nav-only links within max_pages=3
    assert node_ids == {
        "https://docs.test/",
        "https://docs.test/tutorial",
        "https://docs.test/guide",
    }
    summary = result["summary"]
    assert summary["stop_reason"] == "max_pages_reached"
    assert summary["unvisited_queue_count"] == 2
    assert summary["skipped_locale_link_count"] == 2
    assert summary["skipped_external_link_count"] == 1
    assert summary["excluded_locale_paths"] is True


