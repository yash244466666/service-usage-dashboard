# Service Pulse

A one-screen operations dashboard built from thirty days of service usage. It turns 241 imperfect daily records into a morning read on error rate, latency, spend, and what changed.

**Live demo:** <https://yash244466666.github.io/service-usage-dashboard/>  
**Stack:** Next.js 16 (App Router) · React 19 · Tailwind CSS 4 · TypeScript. No database, no external services, no secrets.

[![Deploy to GitHub Pages](https://github.com/yash244466666/service-usage-dashboard/actions/workflows/pages.yml/badge.svg)](https://github.com/yash244466666/service-usage-dashboard/actions/workflows/pages.yml)

![Service Pulse dashboard](docs/dashboard.png)

<sub>Light theme at 1440px. Dark: [`docs/dashboard-dark.png`](docs/dashboard-dark.png) · Mobile: [`docs/dashboard-mobile.png`](docs/dashboard-mobile.png).</sub>

## Run it

Requires Node.js 20.9 or newer.

```bash
./run.sh
```

That installs dependencies if needed, builds, and serves the dashboard plus the dynamic API at <http://localhost:3000>. Set `PORT` to use a different port:

```bash
PORT=8080 ./run.sh
```

For development:

```bash
npm install
npm run dev
```

Tests and checks:

```bash
npm test          # 14 pipeline + API tests
npm run typecheck
npm run build
```

## GitHub Pages

The live demo is a static export. GitHub Pages cannot execute a Next.js route handler, so the Pages build moves the API route aside and ships the page with the same pure pipeline running in the browser. That is why the demo filters instantly and works offline of any server.

```bash
npm run build:pages   # writes out/ with basePath /service-usage-dashboard
```

The workflow at `.github/workflows/pages.yml` runs typecheck, tests, the static build, and the Pages deployment on every push to `main`. The full queryable API remains available in the server build described above.

## What is where

| Path | Purpose |
| --- | --- |
| `src/lib/pipeline.ts` | Pure data handling: validation, repairs, filtering, aggregation, insights |
| `src/lib/dataset.ts` | The single snapshot import used by both the server and the browser build |
| `src/app/api/dashboard/route.ts` | Dynamic JSON API, query validation, 400/500 handling |
| `src/app/page.tsx` | Server-renders the initial dashboard from the cleaned data |
| `src/components/` | Client dashboard, chart, table, insight cards, quality disclosure |
| `scripts/build-pages.sh` | Static export for GitHub Pages; temporarily excludes the API route |
| `tests/pipeline.test.ts` | Tests over the real snapshot and synthetic bad rows |
| `data/service-usage.json` | Source snapshot (SHA-256 `b819e48538d09905f4a7a8b7c9cafab2da390ae0dc642480c698ec87220412c3`) |

The page is server-rendered with the initial 7-day view. Filter changes run `buildDashboard` in the browser against the same snapshot, so the headline cards, chart, table, and URL update without a round trip. The server build also exposes the same logic through `/api/dashboard` for integrations; the two paths cannot disagree because they share the pipeline.

## The numbers

The three headline cards are:

1. **Error rate** — total errors ÷ total requests across the selected range.
2. **Median p95** — the median of per-service daily p95 values. I deliberately did not average percentiles across services; that needs request-level histograms. The table shows every service's own p95, and the card names the slowest service in the range.
3. **Spend** — sum of daily `cost_usd`. It is an estimate from the source, and credits are included.

Each headline compares the selected range with the immediately preceding range of equal length, and the comparison line shows the prior value. The default is the latest 7 days so the headline cards and the Morning brief describe the same window; 14- and 30-day views are one click away. The service filter applies to the headline cards and the trend chart. The table always shows all eight services so it can act as a navigator; the focused row is highlighted.

The **Morning brief** is intentionally fleet-wide and independent of the filters. It always compares the latest seven complete days with the seven before them, then ranks the signals. That gives the page a stable answer to "what changed while I was away?" even while someone is drilling into a service or date range.

## Interface details

- **Shareable views.** Every filter change is written to the URL (`?service=search&from=…&to=…`), and the page reads that URL on mount. The filter bar has **Copy link** and a **Reset** action when the view is not the default.
- **Service search.** The Services card has a table-local finder across service names and regions; the global service selector still drives the headline metrics.
- **Mobile-first table.** Small screens get tappable service cards with the same metrics, deltas, and sparklines instead of a clipped six-column table.
- **Honest chart axes.** Error rate and spend stay zero-based. p95 and request volume use a padded axis so week-to-week movement is visible, with a note stating where the axis starts and no area fill when it is zoomed.
- **No loading states.** Filtering is local computation, so there is no spinner, stale-data flash, or failed request in the demo.
- **Data-quality trail.** The footer disclosure lists every row-level adjustment and the coverage counts, and every API response carries the same `quality` block.

## Data decisions

The source has **241 rows**. After cleaning it has **240 service-days: 8 services × 30 days, complete coverage**.

| Issue found | What I did | Why |
| --- | --- | --- |
| Exact duplicate: `payments-api`, 2026-10-12 | Dropped the second copy | Same service-day, every field identical |
| Orphan label: `Payments-API`, 2026-10-19, 588,035 requests | Reassigned to `web-gateway` | `web-gateway` is the only recurring service missing that day; the region matches; 588,035 sits next to web-gateway's ~583,390 median and far from payments-api's ~89,670. Without the repair, naive case-normalisation would make payments-api look ~7× higher on the 19th, while web-gateway would miss a day and show a false +21% traffic surge week over week |
| Two rows with missing `p95_ms`: `media-resize` 2026-10-05, `auth-api` 2026-10-15 | Kept the rows; excluded those values from latency aggregates; the chart shows a gap | Dropping the whole row would understate requests, errors, and cost |
| Negative cost: `search`, 2026-10-09, −$130.28 | Kept it in spend as a credit/refund; flagged it in the quality panel | Negative daily cost is valid accounting data; clipping it would misstate the total |
| Invalid rows | Rejected with a field-level reason, logged | Better to lose a provably bad row than poison every aggregate |
| Missing service-days | A gap in the trend; coverage is shown | No invented data |

The relabel rule is deliberately conservative. It fires only when all of these hold:

- the row's normalized label collides with an existing service-day;
- exactly one **recurring** service has no record on that date;
- the row's region matches that service's usual region;
- the row's request volume is within about 4× of the missing service's median and at least 2× closer (on a log scale) than the service it arrived under.

Anything weaker is dropped as a conflict and reported, never guessed. The full list of edits is in the dashboard's **Data quality** disclosure and in every API response under `quality.adjustments`.

Validation also covers: real ISO dates, non-empty service labels, non-negative integer request/error counts, non-negative or null `p95_ms`, finite `cost_usd` (negative allowed), and numeric strings for numeric fields. In this snapshot no rows fail validation.

## What the page points out on its own

The watchlist is generated from the cleaned data by the same pipeline:

- **`search` is degrading** — error rate 0.84% → 2.70% and p95 264 ms → 1,102 ms over the latest seven days; the latest day is 3.59% errors and 1,389 ms p95.
- **Fleet error rate is up 0.26 pp** — the increase is concentrated in search; the other seven services stayed within 0.10 pp.
- Latency and traffic signals are generated by the same rules (p95 +20%, or requests +10% with unit cost stable), but neither fires in this snapshot.

The insight thresholds are in `buildInsights` in `src/lib/pipeline.ts` and covered by tests. The search degradation is the clear signal in this dataset; the page does not need to invent a second one.

## API

The dynamic API is available in the server build (`./run.sh`), not on the GitHub Pages static demo:

```bash
curl 'http://localhost:3000/api/dashboard?service=search&from=2026-10-24&to=2026-10-30'
```

`GET /api/dashboard`

| Parameter | Accepted | Default |
| --- | --- | --- |
| `service` | `all`, or a service name (case-insensitive) | `all` |
| `from` | `YYYY-MM-DD` | 6 days before `to` |
| `to` | `YYYY-MM-DD` | latest date in the snapshot |

The response contains `catalog`, `query` (including the previous comparison window), `kpis`, `series`, `serviceRows`, `insights`, and `quality`. Invalid input returns HTTP 400 with `{ "error": "..." }`; the range is capped at 366 days.

## Tests

`npm test` runs 14 tests with Vitest, including:

- the real snapshot: 241 → 240 rows, duplicate removal, the `Payments-API` → `web-gateway` repair, missing-p95 retention, negative-cost retention;
- totals reconciled between the KPI payload and the per-service table;
- the default 7-day window and the same search error rate shown in the watchlist;
- service and date filtering, including case-insensitive service names and the 30-day no-prior-period case;
- p95 gaps in the series without dropping the row;
- the generated `search` degradation, fleet, and "no false volume surge" insights;
- invalid rows, malformed dates/counts, and non-array input;
- a direct call to the API route for 200 and 400 paths.

The static export and the page were also exercised in a headless browser: service filter, 7/14/30-day presets, table search, copy link, reset, deep links, chart toggle, mobile card layout, console errors, and page-level overflow. That browser pass is not committed as a test because it needs a browser binary; the committed suite covers the data and API.

## One thing I'd change

**Move the 19 October repair out of the dashboard and into ingestion.** A read-only dashboard should not be deciding which service owns a production record. The better system enforces a unique `(service_id, date)` contract upstream, has services emit an immutable canonical ID alongside the display name, and sends conflicting rows to a quarantine queue for a human or the owning team to resolve. This page would then read a table where every service-day is already unique and trustworthy.

The heuristic here is deterministic and fully disclosed, and it is tested, but it is still an inference about ownership. Moving that inference to the source would let the dashboard stay a pure read path. As a smaller limit, the headline p95 is a median of per-service values, not a true fleet percentile; computing that properly would require request-level histograms or t-digests at ingestion.

## Known limits

- GitHub Pages hosts the static demo; the queryable API runs in the local/server build. This is a platform limitation, not a missing endpoint: the same page and the tested API ship from one codebase.
- The snapshot is static; there is no ingestion or authentication. This is a read-only demo, not a production deployment.
- The service finder filters the table locally. With a much larger fleet I would make the global service selector searchable too, and push filtering to the API rather than bundling the snapshot.
- The watchlist thresholds are simple, explainable rules, not anomaly detection with seasonality. A 7-vs-7 comparison already handles the weekly shape visible in the data, but it will not catch a gradual drift hidden by a stable prior week.
