# Service Pulse

A one-screen operations dashboard built from thirty days of service usage. It turns 241 imperfect daily records into a morning read on error rate, latency, spend, and what changed.

**Stack:** Next.js 16 (App Router) · React 19 · Tailwind CSS 4 · TypeScript. No database, no external services, no secrets.

![Service Pulse dashboard](docs/dashboard.png)

<sub>Light theme at 1440px. Dark: [`docs/dashboard-dark.png`](docs/dashboard-dark.png) · Mobile: [`docs/dashboard-mobile.png`](docs/dashboard-mobile.png).</sub>

## Run it

Requires Node.js 20.9 or newer.

```bash
./run.sh
```

That installs dependencies if needed, builds, and serves the dashboard at <http://localhost:3000>. Set `PORT` to use a different port:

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

## What is where

| Path | Purpose |
| --- | --- |
| `src/lib/pipeline.ts` | Pure data handling: validation, repairs, filtering, aggregation, insights |
| `src/app/api/dashboard/route.ts` | JSON API, query validation, 400/500 handling |
| `src/app/page.tsx` | Server-renders the initial dashboard from the cleaned data |
| `src/components/` | Client dashboard, chart, table, insight cards, quality disclosure |
| `tests/pipeline.test.ts` | Tests over the real snapshot and synthetic bad rows |
| `data/service-usage.json` | Source snapshot (SHA-256 `b819e48538d09905f4a7a8b7c9cafab2da390ae0dc642480c698ec87220412c3`) |

The page is server-rendered with the initial range, then refetches `/api/dashboard` when a filter changes. The API and the page use the same pipeline, so the first paint and later interactions can't disagree.

## The numbers

The three headline cards are:

1. **Error rate** — total errors ÷ total requests across the selected range.
2. **Median p95** — the median of per-service daily p95 values. I deliberately did not average percentiles across services; that needs request-level histograms. The table shows every service's own p95, and the card names the slowest service in the range.
3. **Spend** — sum of daily `cost_usd`. It is an estimate from the source, and credits are included.

Each headline compares the selected range with the immediately preceding range of equal length. The service filter applies to the headline cards and the trend chart. The table always shows all eight services so it can act as a navigator; the focused row is highlighted.

The **Morning brief** is intentionally fleet-wide and independent of the filters. It always compares the latest seven complete days with the seven before them, then ranks the signals. That gives the page a stable answer to "what changed while I was away?" even while someone is drilling into a date range.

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

The watchlist is generated server-side from the cleaned data:

- **`search` is degrading** — error rate 0.84% → 2.70% and p95 264 ms → 1,102 ms over the latest seven days; the latest day is 3.59% errors and 1,389 ms p95.
- **Fleet error rate is up 0.26 pp** — the increase is concentrated in search; the other seven services stayed within 0.10 pp.
- Latency and traffic signals are generated by the same rules (p95 +20%, or requests +10% with unit cost stable), but neither fires in this snapshot.

The insight thresholds are in `buildInsights` in `src/lib/pipeline.ts` and covered by tests. The search degradation is the clear signal in this dataset; the page does not need to invent a second one.

## API

```bash
curl 'http://localhost:3000/api/dashboard?service=search&from=2026-10-24&to=2026-10-30'
```

`GET /api/dashboard`

| Parameter | Accepted | Default |
| --- | --- | --- |
| `service` | `all`, or a service name (case-insensitive) | `all` |
| `from` | `YYYY-MM-DD` | 13 days before `to` |
| `to` | `YYYY-MM-DD` | latest date in the snapshot |

The response contains `catalog`, `query` (including the previous comparison window), `kpis`, `series`, `serviceRows`, `insights`, and `quality`. Invalid input returns HTTP 400 with `{ "error": "..." }`; the range is capped at 366 days.

## Tests

`npm test` runs 14 tests with Vitest, including:

- the real snapshot: 241 → 240 rows, duplicate removal, the `Payments-API` → `web-gateway` repair, missing-p95 retention, negative-cost retention;
- totals reconciled between the KPI payload and the per-service table;
- service and date filtering, including case-insensitive service names and the 30-day no-prior-period case;
- p95 gaps in the series without dropping the row;
- the generated `search` degradation, fleet, and "no false volume surge" insights;
- invalid rows, malformed dates/counts, and non-array input;
- a direct call to the API route for 200 and 400 paths.

The page was also exercised in a headless browser: service filter, date presets, chart metric toggle, quality disclosure, console errors, and mobile horizontal overflow. That interactive check is not committed as a test because it needs a browser binary; the committed suite covers the data and API.

## One thing I'd change

**Move the 19 October repair out of the dashboard and into ingestion.** A read-only dashboard should not be deciding which service owns a production record. The better system enforces a unique `(service_id, date)` contract upstream, has services emit an immutable canonical ID alongside the display name, and sends conflicting rows to a quarantine queue for a human or the owning team to resolve. This page would then read a table where every service-day is already unique and trustworthy.

The heuristic here is deterministic and fully disclosed, and it is tested, but it is still an inference about ownership. Moving that inference to the source would let the dashboard stay a pure read path. As a smaller limit, the headline p95 is a median of per-service values, not a true fleet percentile; computing that properly would require request-level histograms or t-digests at ingestion.

## Known limits

- The snapshot is static; there is no ingestion or authentication. This is a read-only demo, not a production deployment.
- A text search box was skipped: with eight services the select is faster, and the table is sortable. If the fleet grew, I'd add a searchable combobox.
- The watchlist thresholds are simple, explainable rules, not anomaly detection with seasonality. A 7-vs-7 comparison already handles the weekly shape visible in the data, but it will not catch a gradual drift hidden by a stable prior week.
