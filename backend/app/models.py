from __future__ import annotations

from pydantic import BaseModel, Field


class CrawlRequest(BaseModel):
    url: str
    max_pages: int = Field(default=50, ge=1, le=100)
    max_depth: int = Field(default=3, ge=0, le=5)


class HeadingItem(BaseModel):
    level: int = Field(ge=1, le=6)
    text: str


class PageNode(BaseModel):
    id: str
    url: str
    path: str
    title: str
    meta_description: str
    status_code: int
    depth: int
    canonical_url: str | None = None
    headings: list[HeadingItem] = Field(default_factory=list)
    in_degree: int = 0
    out_degree: int = 0
    external_link_count: int = 0
    external_links: list[str] = Field(default_factory=list)
    is_redirect: bool = False
    is_broken: bool = False


class PageEdge(BaseModel):
    source: str
    target: str
    is_boilerplate: bool = False


class TopLinkedPage(BaseModel):
    url: str
    in_degree: int


class SiteSummary(BaseModel):
    total_pages: int
    total_internal_links: int
    boilerplate_link_count: int
    max_depth_reached: int
    broken_pages: list[str] = Field(default_factory=list)
    redirect_pages: list[str] = Field(default_factory=list)
    orphan_pages: list[str] = Field(default_factory=list)
    duplicate_titles: dict[str, list[str]] = Field(default_factory=dict)
    top_linked_pages: list[TopLinkedPage] = Field(default_factory=list)
    crawl_duration_sec: float = 0.0


class CrawlResult(BaseModel):
    root_url: str
    nodes: list[PageNode]
    edges: list[PageEdge]
    summary: SiteSummary
