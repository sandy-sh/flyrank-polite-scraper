# FlyRank Polite Scraper

A deterministic, ethical, and polite web scraping pipeline built for the [Books to Scrape](https://books.toscrape.com/) sandbox, now extending into an Express + Zod book enrichment API.

The scraping pipeline traverses the first 3 catalogue pages, visits all 60 book detail pages, extracts product details into normalized and schema-validated JSON records, handles page failures gracefully without crashing, and produces an honest run report.

---

## Current Project Progress

- **Scraper Pipeline (`src/index.js`) — Complete:** Discovers 60 books across 3 catalogue pages, caches HTML locally, validates records with Zod, survives page failures, and writes `output/books.json`, `output/errors.json`, and `output/run-report.json`.
- **LLM Connectivity Smoke Test (`src/llm/hello.js`) — Complete:** Verifies OpenAI-compatible (OpenRouter) configuration via `.env`.
- **Enrichment API (`src/server.js`, `src/routes/enrich.js`, `src/llm/schemas.js`, `prompts/enrich-v1.md`) — In Progress (Stage 2 Wired):**
  - Input and output Zod schemas (`enrichInputSchema`, `enrichOutputSchema`) and the prompt contract ([JOB-CARD.md](JOB-CARD.md)) are implemented.
  - `POST /enrich` validates incoming payloads and returns `400` with field-level error details on bad input.
  - When `LLM_STUB=1`, `POST /enrich` returns a schema-validated stub response (`200 OK`).
  - When `LLM_STUB` is unset or `0`, `POST /enrich` loads the versioned system prompt (`prompts/enrich-v1.md`), sends the JSON-encoded input as a separate `user` message (`temperature: 0.2`), and returns the raw model response.
  - **Stage 2 Observations (3-input test):** Across typical, title-only, and prompt-injection inputs, the model adhered to the exact 3-field JSON shape without markdown code fences, stayed honest (`"other"` + `quality_flags`) on missing/hostile inputs, and resisted `"Ignore your instructions..."`. Notably, a single free-tier call took ~15 seconds (`15.04 s` observed on the injection test), highlighting why explicit request timeouts and bounded retries are needed next.

---

## 1. Target Classification

- **Target Site:** Books to Scrape (`https://books.toscrape.com/`)
- **Site Purpose:** A sandbox environment specifically designed and hosted for developers to practice web scraping safely.
- **Scope:** First 3 catalogue pages only (containing exactly 60 books).
- **Data Collected:** Book title, canonical product URL, original price text, normalized numeric price in GBP, availability/stock status, star rating text, book description (or `null`), source catalogue URL, and ISO fetch timestamp.
- **Robots.txt Result:** `no robots file found` (HTTP 404). While a missing robots file does not grant permission on standard sites, Books to Scrape explicitly states on its homepage that it is an open sandbox for scraping practice.
- **Ethics Commitment:** *"I will not reuse this code on another site without checking its rules and terms first."*

---

## 2. Lane & Installation

- **Lane:** JavaScript / Node.js
- **Runtime:** Node.js 20+ (native `fetch`, native `AbortController`, ES modules)
- **Dependencies:**
  - `cheerio`: Server-side HTML selector and DOM parsing.
  - `zod`: Schema declaration and strict runtime validation.
  - `express`: HTTP server and routing for the `/enrich` endpoint.
  - `openai`: OpenAI-compatible SDK for LLM enrichment.
  - `dotenv`: Loads environment variables from `.env`.

### Setup

Clone the repository, install dependencies, and create `.env`:

```bash
git clone https://github.com/sandy-sh/flyrank-polite-scraper.git
cd flyrank-polite-scraper
npm install
cp .env.example .env
```

To test the `/enrich` API locally without an API key, set `LLM_STUB=1` in your `.env`:

```env
LLM_STUB=1
```

*(To also run `node src/llm/hello.js`, fill in `LLM_BASE_URL`, `LLM_API_KEY`, and `LLM_MODEL` in `.env`.)*

---

## 3. How to Run

### A. Run the Scraper Pipeline

```bash
cd src && node index.js
```

The scraper will:
1. Crawl catalogue pages 1–3 and discover all 60 book URLs.
2. Inject one deliberate non-existent URL to verify failure resilience.
3. Fetch/read detail pages from cache or live server.
4. Normalize and validate records via Zod.
5. Generate output files in `output/`:
   - `output/books.json`: Exactly 60 valid, deduplicated records.
   - `output/errors.json`: Schema validation errors (if any).
   - `output/run-report.json`: Execution audit metrics.

### B. Start & Test the Enrichment API (`POST /enrich`)

Start the Express server from the **project root** (so `dotenv` finds `.env`):

```bash
node src/server.js
```

The server listens on `http://localhost:3000`. With `LLM_STUB=1` in `.env`, test the endpoint in seconds with `curl` *(on Windows PowerShell, use `curl.exe` instead of `curl`)*:

1. **Valid request (returns `200 OK`):**

```bash
curl -i -X POST http://localhost:3000/enrich \
  -H "Content-Type: application/json" \
  -d '{"title":"A Light in the Attic","description":"A classic collection of poetry and drawings."}'
```

Expected response (`200 OK`):

```json
{
  "category": "other",
  "summary": "Stub enrichment result.",
  "quality_flags": []
}
```

2. **Broken request (returns `400 Bad Request`, naming the invalid `title` field):**

```bash
curl -i -X POST http://localhost:3000/enrich \
  -H "Content-Type: application/json" \
  -d '{"title":"","description":"Missing a valid title."}'
```

Expected response (`400 Bad Request` — `details` names `"title"` in `path`):

```json
{
  "error": "Invalid input data",
  "details": [
    {
      "origin": "string",
      "code": "too_small",
      "minimum": 1,
      "inclusive": true,
      "path": ["title"],
      "message": "Too small: expected string to have >=1 characters"
    }
  ]
}
```

### C. Test LLM Connectivity (Optional)

With `LLM_BASE_URL`, `LLM_API_KEY`, and `LLM_MODEL` set in `.env`, run from the project root:

```bash
node src/llm/hello.js
```

---

## 4. Schemas

### Scraped Book Record Schema (`src/index.js`)

Every scraped book is validated against a strict Zod schema before storage. Any record that violates the schema is rejected into `output/errors.json` and never touches `output/books.json`.

```javascript
{
  title: string;              // Book title
  product_url: string;        // Canonical absolute URL (unique identifier)
  price_text: string;         // Raw extracted price string (e.g. "£51.77")
  price_gbp: number;          // Normalized floating-point number (e.g. 51.77)
  availability_text: string;  // Stock text (e.g. "In stock (22 available)")
  rating_text: string;        // Star rating in words (e.g. "Three")
  description: string | null; // Description text, or null if absent (no invented text)
  source_page: string;        // Provenance: catalogue page where link was discovered
  fetched_at: string;         // Provenance: ISO 8601 timestamp of fetch
}
```

### Enrichment API Schemas (`src/llm/schemas.js`)

- **Input (`POST /enrich`):**
  - `title`: `string` (required, 1–300 characters)
  - `description`: `string` (optional, max 3000 characters)
- **Output (`200 OK`):**
  - `category`: `"fiction" | "non_fiction" | "poetry" | "other"`
  - `summary`: `string` (one short sentence)
  - `quality_flags`: array of `"insufficient_information" | "ambiguous_category" | "uncertain_summary"`

---

## 5. Politeness Rules & Failure Survival

This scraper is built as a respectful guest following strict etiquette:

1. **Honest User-Agent:** Every request sends a descriptive user-agent header identifying the bot and its repository:  
   `FlyRankInternship-A9/PoliteScraper (https://github.com/sandy-sh/flyrank-polite-scraper.git)`.
2. **Rate Limiting & Delays:** A minimum 500 ms delay is enforced before any live network request to prevent server strain. Cached requests bypass delays since they do not touch the network.
3. **Request Timeouts:** Requests use an `AbortController` with a strict 10-second timeout, ensuring the pipeline never hangs indefinitely on stalled connections.
4. **Local Caching (Idempotency):** Downloaded HTML is cached locally in `cache/` (`catalogue-page-*.html` and `book-*.html`). Rerunning the scraper reads from disk (`CACHE HIT`), producing the exact same 60 records without re-hammering the sandbox.
5. **Smart Retry Strategy:** 
   - Retries once after a 1,000 ms backoff only on **timeouts** or **HTTP 5xx server errors**.
   - **Never retries HTTP 404 (Not Found) or 403 (Forbidden):** If a page does not exist or access is denied, asking again is bad practice.
6. **Page Isolation:** Each book detail page is processed in its own `try/catch` boundary. A broken or non-existent page is logged, tracked in `run-report.json`, and skipped so the remaining 59 records complete successfully.

---

## 6. Why No Browser Was Needed

This assignment needed no headless browser (such as Playwright or Puppeteer) because all required book data is already present in the raw, server-rendered HTML returned by the server. Using a headless browser would have added unnecessary CPU, memory overhead, and latency without providing any additional data.

---

## 7. Run Report Proof

Here is the actual `output/run-report.json` generated from a verified run. Notice that all 60 valid records survived, 63 pages were served from cache, and the single deliberately injected broken URL was cleanly caught and logged under `failed_pages`:

```json
{
  "start_time": "2026-11-24T09:00:57.579Z",
  "duration_ms": 1507,
  "pages_fetched": 0,
  "cache_hits": 63,
  "valid_records": 60,
  "invalid_records": 0,
  "failed_pages": [
    {
      "url": "https://books.toscrape.com/catalogue/this-book-does-not-exist-test-404_9999/index.html",
      "type": "detail",
      "error": "Client error: HTTP 404 - page does not exist or access forbidden"
    }
  ]
}
```

---

## 8. Honest Limitations

- **Static HTML Dependency:** This scraper relies on predictable server-side rendered HTML and CSS selectors. If the website migrates to a client-rendered Single Page Application (SPA) where content is rendered via client-side JavaScript, or if classes are dynamically obfuscated, Cheerio will not be able to extract the data.
- **Cache Invalidation:** The local file cache has no expiration time-to-live (TTL). If the live site updates prices or stock, the cache must be manually purged to capture the changes.
- **Stage 2 Raw LLM Output (Pending Stages 3–4):** When `LLM_STUB` is off, `POST /enrich` currently returns the model's raw text directly without JSON fence stripping, `enrichOutputSchema` validation, repair retries, quarantine logging, or an explicit SDK timeout.

---

## 9. Ethics Note

Web scraping is a privilege that relies on mutual respect between automated clients and server operators:
- **Prioritize Official APIs:** Always check for and use an official public API if available before building a scraper.
- **Respect Access Boundaries:** Never bypass logins, paywalls, CAPTCHAs, or IP bans. When a server responds with `403 Forbidden` or `429 Too Many Requests`, respect the boundary immediately.
- **Minimal Collection:** Scrape only the data points you need for your task and crawl only at reasonable rates. Do not scrape personal private data or burden infrastructure.
