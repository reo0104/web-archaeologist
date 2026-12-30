import pytest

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


def test_normalize_url_strips_fragments_tracking_and_trailing_slash():
    assert (
        normalize_url(
            "HTTPS://Example.COM:443/about/?utm_source=x&fbclid=123&page=2&b=1&a=2#team"
        )
        == "https://example.com/about?a=2&b=1&page=2"
    )
    # LinkedIn style tracking params are stripped cleanly
    assert (
        normalize_url(
            "https://www.linkedin.com/jobs/view/123/?trk=public_jobs&trkInfo=abc&original_referer=foo&refId=xyz&trackingId=999"
        )
        == "https://www.linkedin.com/jobs/view/123"
    )
    assert normalize_url("https://example.com") == "https://example.com/"
    assert normalize_url("https://example.com/") == "https://example.com/"
    assert normalize_url("http://example.com:80/docs/") == "http://example.com/docs"
    assert (
        normalize_url("../pricing/?gclid=abc", base_url="https://example.com/blog/post")
        == "https://example.com/pricing"
    )


def test_alternate_locale_path_detection():
    root_en = "https://fastapi.tiangolo.com/"
    assert is_alternate_locale_path("https://fastapi.tiangolo.com/ja/tutorial", root_en) is True
    assert is_alternate_locale_path("https://fastapi.tiangolo.com/zh-hant/", root_en) is True
    assert is_alternate_locale_path("https://fastapi.tiangolo.com/tutorial/intro", root_en) is False
    # Tech two-letter paths should NOT be treated as locale prefixes
    assert is_alternate_locale_path("https://fastapi.tiangolo.com/ai/agents", root_en) is False
    assert is_alternate_locale_path("https://fastapi.tiangolo.com/go/sdk", root_en) is False

    root_ja = "https://fastapi.tiangolo.com/ja/"
    assert is_alternate_locale_path("https://fastapi.tiangolo.com/ja/tutorial", root_ja) is False
    assert is_alternate_locale_path("https://fastapi.tiangolo.com/es/tutorial", root_ja) is True


def test_normalize_url_rejects_non_http_schemes():
    assert normalize_url("javascript:void(0)") is None
    assert normalize_url("mailto:test@example.com") is None
    assert normalize_url("ftp://example.com/file") is None
    assert normalize_url("file:///etc/passwd") is None


def test_excluded_resources_and_same_domain():
    assert is_excluded_resource("https://example.com/img/logo.png") is True
    assert is_excluded_resource("https://example.com/assets/app.CSS") is True
    assert is_excluded_resource("https://example.com/report.pdf") is True
    assert is_excluded_resource("https://example.com/about") is False
    assert is_excluded_resource("https://example.com/blog/v1.0-release") is False

    assert is_same_domain("https://example.com/a", "https://example.com/") is True
    assert is_same_domain("https://sub.example.com/a", "https://example.com/") is False
    assert extract_display_path("https://example.com/search?q=abc") == "/search?q=abc"
    assert extract_display_path("https://example.com/") == "/"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "blocked_url",
    [
        "http://127.0.0.1/admin",
        "http://localhost:8000/",
        "http://sub.localhost/test",
        "http://10.0.0.1/internal",
        "http://172.16.0.5/",
        "http://192.168.1.1/",
        "http://169.254.169.254/latest/meta-data/",
        "http://[::1]/",
        "http://[::ffff:127.0.0.1]/",
        "http://0.0.0.0/",
    ],
)
async def test_validate_url_ssrf_blocks_internal_targets(blocked_url: str):
    with pytest.raises(SSRFError):
        await validate_url_ssrf(blocked_url)


@pytest.mark.asyncio
async def test_validate_url_ssrf_blocks_dns_resolving_to_private_ip():
    async def fake_resolver(host: str, port: int) -> list[str]:
        return ["93.184.216.34", "10.0.0.12"]

    with pytest.raises(SSRFError):
        await validate_url_ssrf("https://sneaky.example.com/", resolver=fake_resolver)


@pytest.mark.asyncio
async def test_validate_url_ssrf_allows_public_ip():
    async def fake_resolver(host: str, port: int) -> list[str]:
        return ["93.184.216.34"]

    result = await validate_url_ssrf("https://example.com/", resolver=fake_resolver)
    assert result == "https://example.com/"


@pytest.mark.asyncio
async def test_validate_url_rejects_bad_scheme():
    with pytest.raises(URLValidationError, match="URLの形式が正しくありません"):
        await validate_url_ssrf("ftp://example.com/resource")


@pytest.mark.asyncio
async def test_validate_url_rejects_malformed_single_label_host():
    with pytest.raises(URLValidationError, match="URLの形式が正しくありません"):
        await validate_url_ssrf("https://not-a-url")
