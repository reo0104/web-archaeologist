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

TRACKING_QUERY_PREFIXES: tuple[str, ...] = (
    "utm_",
    "trk",
    "mc_",
    "_hs",
    "hsa_",
    "oly_",
    "vero_",
    "icid",
)

TRACKING_QUERY_EXACT: frozenset[str] = frozenset(
    {
        "fbclid",
        "gclid",
        "yclid",
        "dclid",
        "msclkid",
        "twclid",
        "li_fat_id",
        "lipi",
        "licu",
        "ref",
        "ref_src",
        "ref_url",
        "refid",
        "trackingid",
        "original_referer",
        "originalsubdomain",
        "midtoken",
        "midsig",
        "otptoken",
        "sessionredirect",
        "destredirecturl",
        "fromsignin",
        "igsh",
        "igshid",
        "si",
        "mkt_tok",
        "zanpid",
        "spm",
        "scm",
        "feature",
        "share",
        "s",
    }
)

# Explicit locale path prefixes (avoids false positives on tech paths like /go, /ai, /ui, /io, /js, /py)
KNOWN_LOCALE_PREFIXES: frozenset[str] = frozenset(
    {
        "en",
        "en-us",
        "en-gb",
        "en-au",
        "en-ca",
        "ja",
        "ja-jp",
        "jp",
        "zh",
        "zh-cn",
        "zh-tw",
        "zh-hk",
        "zh-hans",
        "zh-hant",
        "ko",
        "ko-kr",
        "de",
        "de-de",
        "de-at",
        "de-ch",
        "fr",
        "fr-fr",
        "fr-ca",
        "es",
        "es-es",
        "es-mx",
        "es-419",
        "pt",
        "pt-br",
        "pt-pt",
        "ru",
        "ru-ru",
        "it",
        "it-it",
        "tr",
        "tr-tr",
        "uk",
        "uk-ua",
        "vi",
        "vi-vn",
        "ar",
        "fa",
        "pl",
        "pl-pl",
        "nl",
        "nl-nl",
        "sv",
        "sv-se",
        "id",
        "th",
        "he",
        "bn",
        "hi",
        "az",
        "ur",
        "em",
        "cs",
        "da",
        "el",
        "fi",
        "hu",
        "nb",
        "no",
        "ro",
        "sk",
        "sr",
        "bg",
        "ca",
        "hr",
        "lt",
        "lv",
        "sl",
        "et",
        "ta",
        "te",
        "ms",
        "fil",
        "tl",
    }
)


class URLValidationError(ValueError):
    """Raised when a URL is malformed, uses a disallowed scheme, or cannot be resolved."""


class SSRFError(URLValidationError):
    """Raised when a URL resolves to a private, loopback, or restricted IP."""


HostResolver = Callable[[str, int], Awaitable[list[str]]]


def _is_tracking_param(key: str) -> bool:
    lower = key.lower()
    if lower in TRACKING_QUERY_EXACT:
        return True
    return any(lower.startswith(prefix) for prefix in TRACKING_QUERY_PREFIXES)


def normalize_url(raw_url: str, base_url: str | None = None) -> str | None:
    """Normalize a URL according to Web Archaeologist rules.

    - Resolves relative URLs when base_url is provided.
    - Allows only http:// and https:// schemes.
    - Strips fragments (#...).
    - Strips tracking & session query parameters (utm_*, trk*, fbclid, gclid, etc.).
    - Sorts remaining query parameters for stable deduplication.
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

    host_display = f"[{host_lower}]" if ":" in host_lower else host_lower
    if port is not None and not (
        (scheme == "http" and port == 80) or (scheme == "https" and port == 443)
    ):
        netloc = f"{host_display}:{port}"
    else:
        netloc = host_display

    path = parsed.path or "/"
    if path != "/":
        path = path.rstrip("/") or "/"

    if parsed.query:
        filtered_pairs = sorted(
            (k, v)
            for k, v in parse_qsl(parsed.query, keep_blank_values=True)
            if not _is_tracking_param(k)
        )
        query = urlencode(filtered_pairs, doseq=True)
    else:
        query = ""

    return urlunparse((scheme, netloc, path, "", query, ""))


def is_excluded_resource(url: str) -> bool:
    """Return True if the URL path ends with a non-HTML static asset extension."""
    parsed = urlparse(url)
    path_lower = parsed.path.lower()
    last_segment = path_lower.rsplit("/", 1)[-1]
    if "." not in last_segment:
        return False
    ext = "." + last_segment.rsplit(".", 1)[-1]
    return ext in EXCLUDED_EXTENSIONS


def is_same_domain(url: str, root_url: str) -> bool:
    """Return True only when netloc matches the root URL exactly (subdomains are external)."""
    return urlparse(url).netloc.lower() == urlparse(root_url).netloc.lower()


def extract_locale_prefix(url: str) -> str | None:
    """Extract leading locale path segment (e.g., 'ja', 'zh-hans', 'es') if recognized."""
    parsed = urlparse(url)
    segments = [seg for seg in parsed.path.split("/") if seg]
    if not segments:
        return None
    first = segments[0].lower()
    if first in KNOWN_LOCALE_PREFIXES:
        return first
    return None


def is_alternate_locale_path(url: str, root_url: str) -> bool:
    """Return True if url points to a different locale prefix than root_url."""
    target_locale = extract_locale_prefix(url)
    if target_locale is None:
        return False
    root_locale = extract_locale_prefix(root_url)
    return target_locale != root_locale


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
        raise SSRFError(f"不正なIPアドレス（{ip_str}）へのアクセスはブロックされました。") from exc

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
                f"セキュリティ保護のため、内部ネットワークまたは制限対象IP（{candidate}）へのアクセスはブロックされています。"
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
        raise URLValidationError(
            f"ドメイン「{hostname}」が見つかりませんでした。URLのスペルや公開状態をご確認ください。"
        ) from exc

    ips: list[str] = []
    seen: set[str] = set()
    for info in addr_infos:
        sockaddr = info[4]
        if sockaddr:
            ip = str(sockaddr[0]).split("%", 1)[0]
            if ip not in seen:
                seen.add(ip)
                ips.append(ip)
    return ips


async def validate_url_ssrf(
    raw_url: str,
    resolver: HostResolver | None = None,
) -> str:
    """Validate URL scheme, format, and resolved IP addresses against SSRF.

    Returns the normalized URL if safe, otherwise raises URLValidationError / SSRFError
    with clear user-facing Japanese error messages.
    """
    if not raw_url or not raw_url.strip():
        raise URLValidationError("URLを入力してください（例: https://example.com）。")

    stripped = raw_url.strip()
    if any(ch.isspace() for ch in stripped):
        raise URLValidationError("URLに空白が含まれています。正しいURLを入力してください。")

    parsed_raw = urlparse(stripped)
    if parsed_raw.scheme.lower() not in ALLOWED_SCHEMES:
        raise URLValidationError(
            "URLの形式が正しくありません。http:// または https:// で始まるURLを入力してください。"
        )

    normalized = normalize_url(stripped)
    if not normalized:
        raise URLValidationError(
            "URLの形式が正しくありません（例: https://example.com のように入力してください）。"
        )

    parsed = urlparse(normalized)
    hostname = parsed.hostname
    if not hostname:
        raise URLValidationError(
            "有効なドメイン名が含まれていません（例: https://example.com）。"
        )

    # Quick reject obvious localhost names before DNS
    if hostname in {"localhost", "localhost.localdomain"} or hostname.endswith(
        ".localhost"
    ):
        raise SSRFError(
            "セキュリティ保護のため、ローカル環境（localhost）へのアクセスはブロックされています。"
        )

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

    # Reject malformed single-label hostnames like "not-a-url" clearly before DNS lookup
    if "." not in hostname or hostname.startswith(".") or ".." in hostname:
        raise URLValidationError(
            f"URLの形式が正しくありません（「{hostname}」）。https://example.com のようにドメイン名を入力してください。"
        )

    port = parsed.port or (443 if parsed.scheme == "https" else 80)
    resolve_fn = resolver or default_resolve_host
    resolved_ips = await resolve_fn(hostname, port)
    if not resolved_ips:
        raise URLValidationError(
            f"ドメイン「{hostname}」の接続先IPアドレスを取得できませんでした。"
        )

    for ip in resolved_ips:
        _check_ip_address(ip)

    return normalized
