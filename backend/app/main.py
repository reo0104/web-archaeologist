from __future__ import annotations

import asyncio
import json
import os
from collections.abc import AsyncIterator

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

from app.crawler import HARD_MAX_DEPTH, HARD_MAX_PAGES, crawl_site
from app.security import SSRFError, URLValidationError, validate_url_ssrf


def _parse_allowed_origins() -> list[str]:
    raw = os.getenv("ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000")
    origins = [origin.strip() for origin in raw.split(",") if origin.strip()]
    return origins or ["http://localhost:3000"]


app = FastAPI(
    title="Web Archaeologist API",
    version="0.1.0",
    description="Asynchronous website structure crawler and network graph analyzer.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_parse_allowed_origins(),
    allow_credentials=False,
    allow_methods=["GET", "OPTIONS"],
    allow_headers=["*"],
)


def _format_sse(event: str, data: dict) -> str:
    payload = json.dumps(data, ensure_ascii=False)
    return f"event: {event}\ndata: {payload}\n\n"


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/crawl/stream")
async def crawl_stream(
    request: Request,
    url: str = Query(..., min_length=1, description="Starting http(s) URL to crawl"),
    max_pages: int = Query(default=50, ge=1, le=HARD_MAX_PAGES),
    max_depth: int = Query(default=3, ge=0, le=HARD_MAX_DEPTH),
    exclude_locale_paths: bool = Query(
        default=False,
        description="Skip alternate language path prefixes (e.g., /ja/, /es/, /zh/)",
    ),
) -> StreamingResponse:
    # Upfront URL & SSRF validation returns 400 with localized Japanese detail
    try:
        validated_url = await validate_url_ssrf(url)
    except (SSRFError, URLValidationError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    async def event_generator() -> AsyncIterator[str]:
        try:
            async for event_name, payload in crawl_site(
                url=validated_url,
                max_pages=max_pages,
                max_depth=max_depth,
                exclude_locale_paths=exclude_locale_paths,
            ):
                if await request.is_disconnected():
                    break
                yield _format_sse(event_name, payload)
        except asyncio.CancelledError:
            raise
        except (SSRFError, URLValidationError) as exc:
            yield _format_sse("error", {"message": str(exc)})
        except Exception:
            yield _format_sse(
                "error",
                {"message": "クロール処理中に予期しないエラーが発生しました。時間をおいて再度お試しください。"},
            )

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
