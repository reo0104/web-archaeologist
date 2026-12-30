from __future__ import annotations

import asyncio
import ipaddress
import socket
from collections.abc import Awaitable, Callable
from urllib.parse import parse_qsl, urlencode, urljoin, urlparse, urlunparse

ALLOWED_SCHEMES = {"http", "https"}

EXCLUDED_EXTENSIONS: frozenset[str] = frozenset(
    {
        ".jpg",
        ".jpeg",
        ".png",
        ".gif",
        ".webp",
        ".svg",
        ".ico",
        ".bmp",
        ".avif",
        ".tiff",
        ".pdf",
        ".zip",
        ".tar",
        ".gz",
        ".tgz",
        ".bz2",
        ".rar",
        ".7z",
        ".mp4",
        ".mp3",
        ".wav",
        ".ogg",
        ".avi",
        ".mov",
        ".wmv",
        ".webm",
        ".m4v",
        ".m4a",
        ".css",
        ".js",
        ".mjs",
        ".cjs",
        ".map",
        ".xml",
        ".json",
        ".woff",
        ".woff2",
        ".ttf",
        ".eot",
        ".otf",
        ".csv",
        ".xls",
        ".xlsx",
        ".doc",
        ".docx",
        ".ppt",
        ".pptx",
        ".dmg",
        ".exe",
        ".apk",
        ".iso",
    }
)

TRACKING_QUERY_EXACT: frozenset[str] = frozenset(
    {
        "fbclid",
        "gclid",
        "yclid",
        "dclid",
        "msclkid",
        "mc_cid",
        "mc_eid",
    }
)


class URLValidationError(ValueError):
    """Raised when a URL is malformed or uses a disallowed scheme."""


class SSRFError(URLValidationError):
    """Raised when a URL resolves to a private, loopback, or restricted IP."""


HostResolver = Callable[[str, int], Awaitable[list[str]]]


def _is_tracking_param(key: str) -> bool:
    lower = key.lower()
    return lower.startswith("utm_") or lower in TRACKING_QUERY_EXACT


def normalize_url(raw_url: str, base_url: str | None = None) -> str | None:
    """Normalize a URL according to Web Archaeologist rules.

    - Resolves relative URLs when base_url is provided.
    - Allows only http:// and https:// schemes.
    - Strips fragments (#...).
    - Strips tracking query parameters (utm_*, fbclid, gclid, etc.).
    - Normalizes scheme/hostname case and default ports (:80 / :443).
    - Removes trailing slash except for root path "/".
    """
    if not raw_url:
        return None
    cleaned = raw_url.strip()
    if not cleaned:
        return None

    joined = urljoin(base_url, cleaned) if base_url else cleaned
    try:
        parsed = urlparse(joined)
    except ValueError:
        return None

    scheme = parsed.scheme.lower()
    if scheme not in ALLOWED_SCHEMES:
        return None

    hostname = parsed.hostname
    if not hostname:
        return None

    try:
        port = parsed.port
    except ValueError:
        return None

    host_lower = hostname.lower().rstrip(".")
    if not host_lower:
        return None

    # Format IPv6 literal properly in netloc
    host_display = f"[{host_lower}]" if ":" in host_lower else host_lower
    if port is not None and not (
        (scheme == "http" and port == 80) or (scheme == "https" and port == 443)
    ):
        netloc = f"{host_display}:{port}"
    else:
        netloc = host_display

    # Normalize path: root is "/", non-root removes trailing slashes
    path = parsed.path or "/"
    if path != "/":
        path = path.rstrip("/") or "/"

    # Filter tracking parameters while preserving meaningful query params
    if parsed.query:
        filtered_pairs = [
            (k, v)
            for k, v in parse_qsl(parsed.query, keep_blank_values=True)
            if not _is_tracking_param(k)
        ]
        query = urlencode(filtered_pairs, doseq=True)
    else:
        query = ""

    return urlunparse((scheme, netloc, path, "", query, ""))


def is_excluded_resource(url: str) -> bool:
    """Return True if the URL path ends with a non-HTML static asset extension."""
    parsed = urlparse(url)
    path_lower = parsed.path.lower()
    if "." not in path_lower.rsplit("/", 1)[-1]:
        return False
    ext = "." + path_lower.rsplit(".", 1)[-1]
    return ext in EXCLUDED_EXTENSIONS


def is_same_domain(url: str, root_url: str) -> bool:
    """Return True only when netloc matches the root URL exactly (subdomains are external)."""
    return urlparse(url).netloc.lower() == urlparse(root_url).netloc.lower()


def extract_display_path(url: str) -> str:
    """Extract a readable display path such as '/', '/about', or '/search?q=test'."""
    parsed = urlparse(url)
    path = parsed.path or "/"
    if parsed.query:
        return f"{path}?{parsed.query}"
    return path


def _check_ip_address(ip_str: str) -> None:
    try:
        ip_obj = ipaddress.ip_address(ip_str)
    except ValueError as exc:
        raise SSRFError(f"Invalid IP address resolved: {ip_str}") from exc

    candidates: list[ipaddress.IPv4Address | ipaddress.IPv6Address] = [ip_obj]
    if isinstance(ip_obj, ipaddress.IPv6Address) and ip_obj.ipv4_mapped is not None:
        candidates.append(ip_obj.ipv4_mapped)

    for candidate in candidates:
        if (
            candidate.is_private
            or candidate.is_loopback
            or candidate.is_link_local
            or candidate.is_multicast
            or candidate.is_reserved
            or candidate.is_unspecified
        ):
            raise SSRFError(
                f"Access to restricted or internal IP address ({candidate}) is blocked."
            )


async def default_resolve_host(hostname: str, port: int) -> list[str]:
    """Resolve hostname to all IPv4/IPv6 addresses asynchronously."""
    loop = asyncio.get_running_loop()
    try:
        addr_infos = await loop.getaddrinfo(
            hostname,
            port,
            family=socket.AF_UNSPEC,
            type=socket.SOCK_STREAM,
        )
    except socket.gaierror as exc:
        raise SSRFError(f"Failed to resolve host '{hostname}': {exc}") from exc

    ips: list[str] = []
    seen: set[str] = set()
    for info in addr_infos:
        sockaddr = info[4]
        if sockaddr:
            ip = str(sockaddr[0])
            # Strip IPv6 zone identifier if present (e.g., fe80::1%eth0)
            ip = ip.split("%", 1)[0]
            if ip not in seen:
                seen.add(ip)
                ips.append(ip)
    return ips


async def validate_url_ssrf(
    raw_url: str,
    resolver: HostResolver | None = None,
) -> str:
    """Validate URL scheme, format, and resolved IP addresses against SSRF.

    Returns the normalized URL if safe, otherwise raises URLValidationError / SSRFError.
    """
    normalized = normalize_url(raw_url)
    if not normalized:
        raise URLValidationError(
            "Invalid URL. Only valid http:// or https:// URLs are allowed."
        )

    parsed = urlparse(normalized)
    hostname = parsed.hostname
    if not hostname:
        raise URLValidationError("URL must include a valid hostname.")

    # Quick reject obvious localhost names before DNS
    if hostname in {"localhost", "localhost.localdomain"} or hostname.endswith(
        ".localhost"
    ):
        raise SSRFError("Access to localhost is blocked.")

    # Check if hostname itself is already an IP literal
    try:
        ipaddress.ip_address(hostname)
    except ValueError:
        is_ip_literal = False
    else:
        is_ip_literal = True

    if is_ip_literal:
        _check_ip_address(hostname)
        return normalized

    port = parsed.port or (443 if parsed.scheme == "https" else 80)
    resolve_fn = resolver or default_resolve_host
    resolved_ips = await resolve_fn(hostname, port)
    if not resolved_ips:
        raise SSRFError(f"Host '{hostname}' did not resolve to any IP address.")

    for ip in resolved_ips:
        _check_ip_address(ip)

    return normalized
