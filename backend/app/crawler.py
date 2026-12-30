from __future__ import annotations

import asyncio
import time
from collections import deque
from collections.abc import AsyncIterator, Awaitable, Callable
from dataclasses import dataclass, field
from urllib.parse import urljoin, urlparse

import httpx
from bs4 import BeautifulSoup, Tag

from app.analyzer import analyze_crawl
from app.models import HeadingItem, PageEdge, PageNode, StopReason
from app.security import (
    SSRFError,
    URLValidationError,
    extract_display_path,
    is_alternate_locale_path,
    is_excluded_resource,
    is_same_domain,
    normalize_url,
    validate_url_ssrf,
)

USER_AGENT = "WebArchaeologistBot/0.1 (+https://github.com/reo0104/web-archaeologist)"
MAX_CONCURRENCY = 5
HARD_MAX_PAGES = 100
HARD_MAX_DEPTH = 5
OVERALL_TIMEOUT_SEC = 45.0
CONNECT_TIMEOUT_SEC = 5.0
READ_TIMEOUT_SEC = 8.0
MAX_HTML_BYTES = 2 * 1024 * 1024  # 2 MiB guard for low-memory Cloud Run instances
MAX_EXTERNAL_LINKS_STORED = 20
MAX_HEADINGS_STORED = 120
LANDMARK_TAGS = ("header", "nav", "footer")

SSRFValidator = Callable[[str], Awaitable[str]]


@dataclass
class ParsedPageData:
    title: str = ""
    meta_description: str = ""
    canonical_url: str | None = None
    headings: list[HeadingItem] = field(default_factory=list)
    internal_links: list[str] = field(default_factory=list)
    landmark_only_targets: set[str] = field(default_factory=set)
    external_links: list[str] = field(default_factory=list)
    all_external_links: list[str] = field(default_factory=list)
    external_link_count: int = 0
    skipped_locale_links: list[str] = field(default_factory=list)


def _collapse_whitespace(text: str) -> str:
    return " ".join(text.split())


def parse_html_document(
    html: str,
    page_url: str,
    root_url: str,
    *,
    exclude_locale_paths: bool = False,
) -> ParsedPageData:
    """Parse HTML to extract metadata, heading tree, prioritized internal links, and landmark flags.

    Internal links appearing in body/main content (outside header/nav/footer) are ordered
    ahead of landmark-only links so BFS excavation prioritizes real content pages over
    navigation menus and language switchers.
    """
    soup = BeautifulSoup(html, "lxml")

    title = ""
    if soup.title and soup.title.string:
        title = _collapse_whitespace(soup.title.string)
    elif soup.title:
        title = _collapse_whitespace(soup.title.get_text(" ", strip=True))

    meta_description = ""
    for meta in soup.find_all("meta"):
        if not isinstance(meta, Tag):
            continue
        name_attr = meta.get("name")
        if isinstance(name_attr, str) and name_attr.lower() == "description":
            content = meta.get("content")
            if isinstance(content, str):
                meta_description = _collapse_whitespace(content)
                break

    canonical_url: str | None = None
    for link_tag in soup.find_all("link"):
        if not isinstance(link_tag, Tag):
            continue
        rel = link_tag.get("rel")
        rel_values = (
            [r.lower() for r in rel if isinstance(r, str)]
            if isinstance(rel, list)
            else ([rel.lower()] if isinstance(rel, str) else [])
        )
        if "canonical" in rel_values:
            href = link_tag.get("href")
            if isinstance(href, str) and href.strip():
                canonical_url = normalize_url(href, base_url=page_url) or href.strip()
                break

    headings: list[HeadingItem] = []
    for tag in soup.find_all(["h1", "h2", "h3", "h4", "h5", "h6"]):
        if not isinstance(tag, Tag):
            continue
        text = _collapse_whitespace(tag.get_text(" ", strip=True))
        if not text:
            continue
        level = int(tag.name[1])
        headings.append(HeadingItem(level=level, text=text))
        if len(headings) >= MAX_HEADINGS_STORED:
            break

    internal_order: list[str] = []
    internal_seen: set[str] = set()
    appeared_in_landmark: set[str] = set()
    appeared_outside_landmark: set[str] = set()
    skipped_locale_links: list[str] = []
    skipped_locale_seen: set[str] = set()

    external_order: list[str] = []
    external_seen: set[str] = set()
    normalized_page_url = normalize_url(page_url) or page_url

    for anchor in soup.find_all("a", href=True):
        if not isinstance(anchor, Tag):
            continue
        href_val = anchor.get("href")
        if not isinstance(href_val, str):
            continue

        normalized = normalize_url(href_val, base_url=page_url)
        if not normalized:
            continue

        if is_same_domain(normalized, root_url):
            if normalized == normalized_page_url or is_excluded_resource(normalized):
                continue
            if exclude_locale_paths and is_alternate_locale_path(normalized, root_url):
                if normalized not in skipped_locale_seen:
                    skipped_locale_seen.add(normalized)
                    skipped_locale_links.append(normalized)
                continue

            if normalized not in internal_seen:
                internal_seen.add(normalized)
                internal_order.append(normalized)
            in_landmark = anchor.find_parent(LANDMARK_TAGS) is not None
            if in_landmark:
                appeared_in_landmark.add(normalized)
            else:
                appeared_outside_landmark.add(normalized)
        else:
            if normalized not in external_seen:
                external_seen.add(normalized)
                external_order.append(normalized)

    landmark_only_targets = appeared_in_landmark - appeared_outside_landmark

    # Prioritize content links (outside header/nav/footer) before navigation-only links
    content_links = [u for u in internal_order if u not in landmark_only_targets]
    nav_only_links = [u for u in internal_order if u in landmark_only_targets]
    prioritized_internal_links = content_links + nav_only_links

    return ParsedPageData(
        title=title,
        meta_description=meta_description,
        canonical_url=canonical_url,
        headings=headings,
        internal_links=prioritized_internal_links,
        landmark_only_targets=landmark_only_targets,
        external_links=external_order[:MAX_EXTERNAL_LINKS_STORED],
        all_external_links=external_order,
        external_link_count=len(external_order),
        skipped_locale_links=skipped_locale_links,
    )


async def _read_bounded_html(response: httpx.Response) -> str:
    """Read response text up to MAX_HTML_BYTES to protect memory."""
    chunks: list[bytes] = []
    total = 0
    async for chunk in response.aiter_bytes():
        remaining = MAX_HTML_BYTES - total
        if remaining <= 0:
            break
        if len(chunk) > remaining:
            chunks.append(chunk[:remaining])
            break
        chunks.append(chunk)
        total += len(chunk)
    raw = b"".join(chunks)
    encoding = response.encoding or "utf-8"
    return raw.decode(encoding, errors="replace")


async def _resolve_root_redirects(
    initial_url: str,
    client: httpx.AsyncClient,
    validator: SSRFValidator,
    max_hops: int = 3,
) -> str:
    """Follow cross-scheme (http->https) or cross-host (apex->www) redirects on the root URL."""
    current_url = initial_url
    for _ in range(max_hops):
        await validator(current_url)
        try:
            async with client.stream("GET", current_url) as resp:
                if 300 <= resp.status_code < 400:
                    location = resp.headers.get("location")
                    if not location:
                        return current_url
                    next_url = normalize_url(location, base_url=current_url)
                    if not next_url or next_url == current_url:
                        return current_url
                    await validator(next_url)

                    cur_parsed = urlparse(current_url)
                    nxt_parsed = urlparse(next_url)
                    if cur_parsed.netloc != nxt_parsed.netloc or (
                        cur_parsed.scheme != nxt_parsed.scheme
                        and cur_parsed.path == nxt_parsed.path
                    ):
                        current_url = next_url
                        continue
                return current_url
        except SSRFError:
            raise
        except httpx.HTTPError:
            return current_url
    return current_url


@dataclass
class _FetchOutcome:
    node: PageNode
    discovered_internal_links: list[str]
    landmark_only_targets: set[str]
    all_external_links: list[str] = field(default_factory=list)
    skipped_locale_links: list[str] = field(default_factory=list)


async def _fetch_single_page(
    url: str,
    depth: int,
    root_url: str,
    client: httpx.AsyncClient,
    semaphore: asyncio.Semaphore,
    validator: SSRFValidator,
    *,
    exclude_locale_paths: bool = False,
) -> _FetchOutcome:
    """Fetch and parse a single page with SSRF verification and canonical redirect handling."""
    async with semaphore:
        fetch_url = url
        max_canonical_hops = 2

        try:
            for hop in range(max_canonical_hops + 1):
                try:
                    await validator(fetch_url)
                except URLValidationError:
                    return _FetchOutcome(
                        node=PageNode(
                            id=url,
                            url=url,
                            path=extract_display_path(url),
                            title="",
                            meta_description="",
                            status_code=0,
                            depth=depth,
                            is_broken=True,
                        ),
                        discovered_internal_links=[],
                        landmark_only_targets=set(),
                    )

                async with client.stream("GET", fetch_url) as response:
                    status_code = response.status_code
                    is_redirect = 300 <= status_code < 400
                    is_broken = status_code >= 400

                    if is_redirect:
                        location = response.headers.get("location")
                        redirect_targets: list[str] = []
                        if location:
                            raw_next_url = urljoin(fetch_url, location.strip())
                            target_url = normalize_url(raw_next_url)
                            if target_url:
                                try:
                                    await validator(raw_next_url)
                                except URLValidationError:
                                    return _FetchOutcome(
                                        node=PageNode(
                                            id=url,
                                            url=url,
                                            path=extract_display_path(url),
                                            title=f"Redirect blocked ({status_code})",
                                            meta_description="リダイレクト先がSSRFポリシーによりブロックされました。",
                                            status_code=status_code,
                                            depth=depth,
                                            is_redirect=True,
                                            is_broken=True,
                                        ),
                                        discovered_internal_links=[],
                                        landmark_only_targets=set(),
                                    )

                                # Follow trailing-slash / canonical self-redirects transparently
                                if (
                                    target_url == url
                                    and raw_next_url != fetch_url
                                    and hop < max_canonical_hops
                                ):
                                    fetch_url = raw_next_url
                                    continue

                                if (
                                    target_url != url
                                    and is_same_domain(target_url, root_url)
                                    and not is_excluded_resource(target_url)
                                    and not (
                                        exclude_locale_paths
                                        and is_alternate_locale_path(target_url, root_url)
                                    )
                                ):
                                    redirect_targets.append(target_url)

                        return _FetchOutcome(
                            node=PageNode(
                                id=url,
                                url=url,
                                path=extract_display_path(url),
                                title=f"Redirect ({status_code})",
                                meta_description=(
                                    f"リダイレクト先: {redirect_targets[0]}"
                                    if redirect_targets
                                    else ""
                                ),
                                status_code=status_code,
                                depth=depth,
                                out_degree=len(redirect_targets),
                                is_redirect=True,
                                is_broken=False,
                            ),
                            discovered_internal_links=redirect_targets,
                            landmark_only_targets=set(),
                        )

                    content_type = response.headers.get("content-type", "").lower()
                    if (
                        "text/html" in content_type
                        or "application/xhtml+xml" in content_type
                    ):
                        html = await _read_bounded_html(response)
                        parsed = parse_html_document(
                            html,
                            fetch_url,
                            root_url,
                            exclude_locale_paths=exclude_locale_paths,
                        )
                        return _FetchOutcome(
                            node=PageNode(
                                id=url,
                                url=url,
                                path=extract_display_path(url),
                                title=parsed.title,
                                meta_description=parsed.meta_description,
                                status_code=status_code,
                                depth=depth,
                                canonical_url=parsed.canonical_url,
                                headings=parsed.headings,
                                out_degree=len(parsed.internal_links),
                                external_link_count=parsed.external_link_count,
                                external_links=parsed.external_links,
                                is_redirect=False,
                                is_broken=is_broken,
                            ),
                            discovered_internal_links=parsed.internal_links,
                            landmark_only_targets=parsed.landmark_only_targets,
                            all_external_links=parsed.all_external_links,
                            skipped_locale_links=parsed.skipped_locale_links,
                        )

                    return _FetchOutcome(
                        node=PageNode(
                            id=url,
                            url=url,
                            path=extract_display_path(url),
                            title="",
                            meta_description="",
                            status_code=status_code,
                            depth=depth,
                            is_redirect=False,
                            is_broken=is_broken,
                        ),
                        discovered_internal_links=[],
                        landmark_only_targets=set(),
                    )
        except (httpx.HTTPError, asyncio.TimeoutError):
            return _FetchOutcome(
                node=PageNode(
                    id=url,
                    url=url,
                    path=extract_display_path(url),
                    title="",
                    meta_description="",
                    status_code=0,
                    depth=depth,
                    is_redirect=False,
                    is_broken=True,
                ),
                discovered_internal_links=[],
                landmark_only_targets=set(),
            )

        return _FetchOutcome(
            node=PageNode(
                id=url,
                url=url,
                path=extract_display_path(url),
                title="",
                meta_description="",
                status_code=0,
                depth=depth,
                is_redirect=False,
                is_broken=True,
            ),
            discovered_internal_links=[],
            landmark_only_targets=set(),
        )


async def crawl_site(
    url: str,
    max_pages: int = 50,
    max_depth: int = 3,
    *,
    exclude_locale_paths: bool = False,
    overall_timeout: float = OVERALL_TIMEOUT_SEC,
    concurrency: int = MAX_CONCURRENCY,
    transport: httpx.AsyncBaseTransport | None = None,
    ssrf_validator: SSRFValidator | None = None,
) -> AsyncIterator[tuple[str, dict]]:
    """Run an asynchronous BFS crawl and yield SSE (event_name, payload_dict) tuples."""
    bounded_max_pages = max(1, min(max_pages, HARD_MAX_PAGES))
    bounded_max_depth = max(0, min(max_depth, HARD_MAX_DEPTH))
    bounded_concurrency = max(1, min(concurrency, MAX_CONCURRENCY))
    validator = ssrf_validator or validate_url_ssrf

    start_time = time.monotonic()
    deadline = start_time + overall_timeout

    normalized_root = await validator(url)

    timeout = httpx.Timeout(
        connect=CONNECT_TIMEOUT_SEC,
        read=READ_TIMEOUT_SEC,
        write=CONNECT_TIMEOUT_SEC,
        pool=CONNECT_TIMEOUT_SEC,
    )
    headers = {
        "User-Agent": USER_AGENT,
        "Accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1",
    }

    nodes_map: dict[str, PageNode] = {}
    raw_edges: set[tuple[str, str]] = set()
    landmark_only_edges: set[tuple[str, str]] = set()
    emitted_edges: set[tuple[str, str]] = set()
    skipped_external_urls: set[str] = set()
    skipped_locale_urls: set[str] = set()
    overflow_unvisited_urls: set[str] = set()

    semaphore = asyncio.Semaphore(bounded_concurrency)
    in_flight: set[asyncio.Task[_FetchOutcome]] = set()
    timed_out = False

    client_kwargs: dict = {
        "timeout": timeout,
        "headers": headers,
        "follow_redirects": False,
        "limits": httpx.Limits(
            max_connections=bounded_concurrency * 2,
            max_keepalive_connections=bounded_concurrency,
        ),
    }
    if transport is not None:
        client_kwargs["transport"] = transport

    async with httpx.AsyncClient(**client_kwargs) as client:
        root_url = await _resolve_root_redirects(normalized_root, client, validator)

        visited: set[str] = {root_url}
        queue: deque[tuple[str, int]] = deque([(root_url, 0)])
        scheduled_count = 0

        def _schedule_available() -> None:
            nonlocal scheduled_count
            while (
                queue
                and len(in_flight) < bounded_concurrency
                and scheduled_count < bounded_max_pages
                and time.monotonic() < deadline
            ):
                next_url, next_depth = queue.popleft()
                scheduled_count += 1
                task = asyncio.create_task(
                    _fetch_single_page(
                        url=next_url,
                        depth=next_depth,
                        root_url=root_url,
                        client=client,
                        semaphore=semaphore,
                        validator=validator,
                        exclude_locale_paths=exclude_locale_paths,
                    )
                )
                in_flight.add(task)

        try:
            _schedule_available()

            while in_flight:
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    timed_out = True
                    break

                done, pending = await asyncio.wait(
                    in_flight,
                    timeout=remaining,
                    return_when=asyncio.FIRST_COMPLETED,
                )
                in_flight = set(pending)

                if not done:
                    timed_out = True
                    break

                for task in done:
                    try:
                        outcome = task.result()
                    except asyncio.CancelledError:
                        continue
                    except Exception:
                        continue

                    node = outcome.node
                    nodes_map[node.id] = node
                    skipped_external_urls.update(outcome.all_external_links)
                    skipped_locale_urls.update(outcome.skipped_locale_links)

                    for target_url in outcome.discovered_internal_links:
                        if target_url == node.id:
                            continue
                        edge_pair = (node.id, target_url)
                        raw_edges.add(edge_pair)
                        if target_url in outcome.landmark_only_targets:
                            landmark_only_edges.add(edge_pair)

                        if target_url not in visited and node.depth + 1 <= bounded_max_depth:
                            if len(visited) < bounded_max_pages:
                                visited.add(target_url)
                                queue.append((target_url, node.depth + 1))
                            else:
                                overflow_unvisited_urls.add(target_url)

                    yield ("node", node.model_dump())

                    for src, tgt in list(raw_edges):
                        if (
                            (src == node.id or tgt == node.id)
                            and src in nodes_map
                            and tgt in nodes_map
                            and (src, tgt) not in emitted_edges
                        ):
                            emitted_edges.add((src, tgt))
                            live_edge = PageEdge(
                                source=src,
                                target=tgt,
                                is_boilerplate=(src, tgt) in landmark_only_edges,
                            )
                            yield ("edge", live_edge.model_dump())

                    yield (
                        "progress",
                        {
                            "crawled": len(nodes_map),
                            "queued": len(queue) + len(in_flight),
                            "max_pages": bounded_max_pages,
                            "current_url": node.url,
                            "current_path": node.path,
                        },
                    )

                _schedule_available()
        finally:
            for task in in_flight:
                task.cancel()
            if in_flight:
                await asyncio.gather(*in_flight, return_exceptions=True)

    unvisited_count = len(queue) + len(overflow_unvisited_urls - set(nodes_map.keys()))
    stop_reason: StopReason = "completed"
    if timed_out:
        stop_reason = "timeout"
    elif len(nodes_map) >= bounded_max_pages and unvisited_count > 0:
        stop_reason = "max_pages_reached"

    duration = time.monotonic() - start_time
    result = analyze_crawl(
        root_url=root_url,
        nodes_map=nodes_map,
        raw_edges=raw_edges,
        landmark_only_edges=landmark_only_edges,
        crawl_duration_sec=duration,
        stop_reason=stop_reason,
        unvisited_queue_count=unvisited_count,
        skipped_external_link_count=len(skipped_external_urls),
        skipped_locale_link_count=len(skipped_locale_urls),
        excluded_locale_paths=exclude_locale_paths,
    )
    yield ("complete", result.model_dump())
