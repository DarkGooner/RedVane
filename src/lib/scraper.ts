// src/lib/scraper/index.ts
//
// Drop-in replacement for the Playwright-based Scraper.
// Delegates all crawling to the Python crawl4ai microservice running on
// SCRAPER_SERVICE_URL (default: http://localhost:3001).
//
// The public API is identical to the original:
//   Scraper.scrape(url) => Promise<{ content: string; title: string }>

const SCRAPER_SERVICE_URL =
  process.env.SCRAPER_SERVICE_URL?.replace(/\/$/, '') || 'http://localhost:3001';

/** How long to wait for the scraper service before giving up (ms). */
const REQUEST_TIMEOUT_MS = 25_000;

interface ScrapeResponse {
  content: string;
  title: string;
  success: boolean;
}

class Scraper {
  /**
   * Scrape a URL via the crawl4ai microservice.
   * Never throws — on any failure it returns a safe fallback object.
   */
  static async scrape(
    url: string,
  ): Promise<{ content: string; title: string }> {
    const endpoint = `${SCRAPER_SERVICE_URL}/scrape?url=${encodeURIComponent(url)}`;

    try {
      const response = await fetch(endpoint, {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (!response.ok) {
        throw new Error(
          `Scraper service responded with HTTP ${response.status}`,
        );
      }

      const data = (await response.json()) as ScrapeResponse;

      return {
        content: data.content,
        title: data.title,
      };
    } catch (err) {
      console.error(`[Scraper] Error scraping ${url}:`, err);

      return {
        title: 'Failed to scrape',
        content: `# ${url}\n\nError scraping content.`,
      };
    }
  }
}

export default Scraper;