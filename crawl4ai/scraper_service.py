# scraper_service.py
# Installation:
#   pip install crawl4ai fastapi uvicorn
#   crawl4ai-setup   (downloads browser binaries)
#
# Run:
#   uvicorn scraper_service:app --host 0.0.0.0 --port 3001

import asyncio
import logging
from contextlib import asynccontextmanager
from typing import Optional

import uvicorn
from fastapi import FastAPI, HTTPException, Query
from pydantic import BaseModel

from crawl4ai import AsyncWebCrawler
from crawl4ai.async_configs import BrowserConfig, CrawlerRunConfig
from crawl4ai.content_filter_strategy import PruningContentFilter
from crawl4ai.markdown_generation_strategy import DefaultMarkdownGenerator

# ---------------------------------------------------------------------------
# Logging
# ---------------------------------------------------------------------------

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("scraper_service")

# ---------------------------------------------------------------------------
# Shared crawler (kept alive for the process lifetime)
# ---------------------------------------------------------------------------

crawler: Optional[AsyncWebCrawler] = None

BROWSER_CONFIG = BrowserConfig(
    headless=True,
    verbose=False,
    extra_args=[
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu",
        "--disable-blink-features=AutomationControlled",
    ],
    user_agent=(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/123.0.0.0 Safari/537.36"
    ),
)

RUN_CONFIG = CrawlerRunConfig(
    markdown_generator=DefaultMarkdownGenerator(
        content_filter=PruningContentFilter(threshold=0.5),
        options={"ignore_links": False},
    ),
    page_timeout=20000,          # 20 s navigation timeout
    wait_until="domcontentloaded",
    # Magic mode enables anti-bot evasion (disables webdriver flag, etc.)
    magic=True,
    simulate_user=True,
    override_navigator=True,
)

# ---------------------------------------------------------------------------
# Lifespan: start/stop the shared crawler
# ---------------------------------------------------------------------------

@asynccontextmanager
async def lifespan(app: FastAPI):
    global crawler
    logger.info("Starting shared AsyncWebCrawler…")
    crawler = AsyncWebCrawler(config=BROWSER_CONFIG)
    await crawler.start()
    logger.info("Crawler ready.")
    yield
    logger.info("Shutting down crawler…")
    await crawler.close()

# ---------------------------------------------------------------------------
# App
# ---------------------------------------------------------------------------

app = FastAPI(title="Crawl4AI Scraper Service", lifespan=lifespan)

# ---------------------------------------------------------------------------
# Models
# ---------------------------------------------------------------------------

class ScrapeResponse(BaseModel):
    content: str
    title: str
    success: bool

# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@app.get("/health")
async def health():
    return {"status": "ok"}


@app.get("/scrape", response_model=ScrapeResponse)
async def scrape(url: str = Query(..., description="URL to scrape")):
    if crawler is None:
        raise HTTPException(status_code=503, detail="Crawler not initialised")

    logger.info(f"Scraping: {url}")

    try:
        result = await crawler.arun(url=url, config=RUN_CONFIG)
    except Exception as exc:
        logger.error(f"Crawler raised an exception for {url}: {exc}")
        return ScrapeResponse(
            title="Failed to scrape",
            content=f"# {url}\n\nError scraping content: {exc}",
            success=False,
        )

    if not result.success:
        logger.warning(f"Crawl unsuccessful for {url} (status {result.status_code})")
        return ScrapeResponse(
            title="Failed to scrape",
            content=f"# {url}\n\nError scraping content.",
            success=False,
        )

    # Prefer fit_markdown (noise-filtered) over raw markdown
    content = (
        (result.markdown.fit_markdown or result.markdown.raw_markdown or "").strip()
    )

    title: str = ""
    if result.metadata:
        title = result.metadata.get("title", "") or ""

    logger.info(f"Scraped OK: {url} — {len(content)} chars")

    return ScrapeResponse(
        content=f"# {title or 'No title'} - {url}\n{content}",
        title=title or "No title",
        success=True,
    )


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    uvicorn.run("scraper_service:app", host="0.0.0.0", port=3001, reload=False)