# Service Pulse

A one-page dashboard for 30 days of service usage. It's built for an operations lead who has ten minutes in the morning and needs to know three things: are we failing, are we slow, and what does it cost?

**Live demo:** <https://yash244466666.github.io/service-usage-dashboard/>  
**Code:** <https://github.com/yash244466666/service-usage-dashboard>  
**Stack:** Next.js 16, React 19, Tailwind CSS 4, TypeScript. No database and no secrets.

[![Deploy to GitHub Pages](https://github.com/yash244466666/service-usage-dashboard/actions/workflows/pages.yml/badge.svg)](https://github.com/yash244466666/service-usage-dashboard/actions/workflows/pages.yml)

![Service Pulse dashboard](docs/dashboard.png)

<sub>Light theme at 1440px. Dark: [`docs/dashboard-dark.png`](docs/dashboard-dark.png) · Mobile: [`docs/dashboard-mobile.png`](docs/dashboard-mobile.png).</sub>

## The short version

The page shows three numbers, each compared with the period before it:

- **Error rate** — errors divided by requests.
- **Median p95** — a typical service's p95 latency. p95 means 95% of requests finish faster than that number. I didn't average percentiles across services; that would be misleading.
- **Spend** — the sum of daily estimated cost, including credits.

Below that is a daily trend chart and a sortable table of all eight services. A generated **Morning brief** calls out what changed on its own — in this data, `search` got worse while the rest of the fleet stayed steady.

You can filter by service and date range, search the service table, and share the current view with a link.

## Run it

Requires Node.js 20.9 or newer.

```bash
./run.sh
```

That installs dependencies, builds the app, and starts it at <http://localhost:3000>. Change the port if you like:

```bash
PORT=8080 ./run.sh
```

For development:

```bash
npm install
npm run dev
```

Checks:

```bash
npm test          # 14 data and API tests
npm run typecheck
npm run build
```

> **Live demo vs. local:** GitHub Pages can only serve static files. The live page runs the same data pipeline in your browser, so all filters work without a server. The real, queryable API runs with `./run.sh`.

## What I found in the data

The file had 241 rows. Eight services over 30 days should be 240 service-days, so I profiled it before building anything. Five things needed a decision:

- **One exact duplicate** — `payments-api` on 12 Oct. Dropped the second copy.
- **One mislabeled record** — `Payments-API` on 19 Oct. `web-gateway` was the only service missing that day, the region matched, and the row's 588,035 requests were close to web-gateway's 583,390 median, not payments-api's 89,670. I reassigned it to `web-gateway`. If I had simply lowercased the label, payments would look about 7× too high on the 19th, and web-gateway would show a false 21% traffic jump.
- **Two missing p95 values** — `media-resize` on 5 Oct and `auth-api` on 15 Oct. I kept the rows so requests, errors, and cost stayed correct, and left gaps in the latency chart.
- **One negative cost** — `search` on 9 Oct, −$130.28. I kept it as a credit/refund and flagged it.
- **Invalid rows** — rejected with a reason and listed. There were none in this snapshot.

The result is **240 of 240 service-days present**. The relabel rule only fires when one service is clearly missing, the region matches, and the volume is much closer to that service than to the label it arrived with. Anything weaker is dropped and reported, not guessed. Every edit is visible in the page's **Data quality** panel and in the API response.

## The Morning brief

The brief always compares the latest 7 days with the 7 before them, regardless of the filters. It is the part of the page that answers "what changed while I was away?"

In this dataset it says:

- **`search` is degrading** — error rate went from 0.84% to 2.70%, and p95 from 264 ms to 1,102 ms. The latest day is 3.59% errors and 1,389 ms.
- **The fleet is up 0.26 pp overall** — almost entirely because of `search`; the other seven services stayed within 0.10 pp.

The headline cards default to the **latest 7 days** too, so the cards and the brief agree. The 14- and 30-day views are one click away.

## API

The dynamic API runs in the server build:

```bash
curl 'http://localhost:3000/api/dashboard?service=search&from=2026-10-24&to=2026-10-30'
```

`GET /api/dashboard`

- `service` — `all` or a service name, case-insensitive. Defaults to all.
- `from` / `to` — `YYYY-MM-DD`. Defaults to the latest 7 days.
- Invalid input returns HTTP 400 with a short `error` message.

The response includes the headline numbers, daily series, per-service rows, the generated insights, and the data-quality report.

## How it fits together

| File | What it does |
| --- | --- |
| `src/lib/pipeline.ts` | Validates the rows, makes the repairs, filters, aggregates, and generates insights |
| `src/lib/dataset.ts` | The one snapshot import used by both server and browser |
| `data/service-usage.json` | The 241-row source snapshot |
| `src/app/api/dashboard/route.ts` | The dynamic JSON API |
| `src/app/page.tsx` and `src/components/` | The page, chart, table, brief, and quality panel |
| `tests/pipeline.test.ts` | Tests against the real snapshot and deliberately broken rows |
| `scripts/build-pages.sh` | Builds the static GitHub Pages version |

The first page load is server-rendered. After that, filters run in the browser using the same pipeline, which is why the demo works on GitHub Pages and feels instant.

## Deployment

The live site is a static export:

```bash
npm run build:pages
```

The Pages build temporarily excludes the API route, because GitHub Pages can't run server code. The workflow in `.github/workflows/pages.yml` runs typecheck, tests, the static build, and the deployment on every push to `main`.

## Tests and checks

`npm test` runs 14 Vitest tests covering:

- the 241 → 240 cleanup, duplicate removal, label repair, missing p95, and negative cost;
- totals matching between the headline cards and the service table;
- service and date filtering, including case-insensitive names;
- the `search` degradation and the absence of a false traffic spike;
- invalid rows, bad dates/counts, and non-array input;
- the API's 200 and 400 paths.

I also checked the real page in a headless browser at desktop and mobile sizes: filtering, date presets, table search, copy link, reset, deep links, chart switching, console errors, and horizontal overflow. The live URL was then checked with the service filter, search, copy link, and mobile layout.

## One thing I'd change

**Move the 19 October repair out of the dashboard and into ingestion.** A read-only page shouldn't be deciding which service owns a record. I'd enforce a unique `(service_id, date)` contract upstream and send conflicting rows to a quarantine queue. The current fix is deterministic, disclosed, and tested, but it's still an inference; the source system is the right place to resolve it.

A smaller follow-up: store request-level histograms or t-digests so I can compute a true fleet p95, instead of showing the median of each service's p95.

## Limits

- The live demo is static; the queryable API runs locally or on any server.
- There's no ingestion, authentication, or live data source. This is a read-only demo.
- The watchlist uses simple, explainable thresholds. It handles the weekly shape in this data, but it won't catch a slow drift hidden by a stable previous week.
