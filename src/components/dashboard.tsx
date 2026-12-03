"use client";

import { useEffect, useRef, useState } from "react";
import type { DashboardResponse, MetricKey } from "@/lib/types";
import { rawDataset } from "@/lib/dataset";
import { buildDashboard, QueryError } from "@/lib/pipeline";
import {
  METRIC_LABELS,
  addDays,
  formatCompact,
  formatCurrency,
  formatDateLong,
  formatInt,
  formatMs,
  formatPercent,
  formatRange,
} from "@/lib/format";
import KpiCard from "./kpi-card";
import InsightCard from "./insight-card";
import TrendChart from "./trend-chart";
import ServiceTable from "./service-table";
import QualityPanel from "./quality-panel";

const METRICS: MetricKey[] = ["errorRate", "p95", "cost", "requests"];
const DEFAULT_RANGE_DAYS = 7;
const STATIC_EXPORT = process.env.NEXT_PUBLIC_STATIC_EXPORT === "1";
const REPO_URL = "https://github.com/yash244466666/service-usage-dashboard";

type FilterInput = {
  service?: string;
  from?: string;
  to?: string;
};

const fieldLabel =
  "block text-[10px] font-semibold uppercase tracking-[0.12em] text-muted";
const fieldControl =
  "mt-1 h-9 rounded-lg border border-line bg-surface px-3 text-sm text-ink shadow-[0_1px_1px_rgb(16_24_40/0.03)] outline-none transition-colors focus:border-accent focus:ring-2 focus:ring-accent/30";

type DashboardProps = {
  initialData: DashboardResponse;
};

function PulseMark() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 32 32"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 17h5l2.6-7.5 5.4 14 3.2-10 1.7 3.5H29" />
    </svg>
  );
}

function ChevronDown() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 12 12"
      className="pointer-events-none absolute right-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-muted"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m2.5 4.5 3.5 3.5 3.5-3.5" />
    </svg>
  );
}

function sparkTone(
  delta: number | null,
  meaningfulChange: number,
): "accent" | "danger" | "good" {
  if (delta === null || Math.abs(delta) < meaningfulChange) return "accent";
  return delta > 0 ? "danger" : "good";
}

function metricDescription(metric: MetricKey, service: string): string {
  switch (metric) {
    case "errorRate":
      return service === "all"
        ? "Fleet error rate — total errors ÷ total requests."
        : `${service} — daily error rate.`;
    case "p95":
      return service === "all"
        ? "Daily median of the services' p95 values."
        : `${service} — daily p95 latency.`;
    case "cost":
      return "Estimated daily spend; credits and refunds are included.";
    case "requests":
      return "Daily request volume.";
  }
}

export default function Dashboard({ initialData }: DashboardProps) {
  const [data, setData] = useState(initialData);
  const [service, setService] = useState(initialData.query.service);
  const [from, setFrom] = useState(initialData.query.from);
  const [to, setTo] = useState(initialData.query.to);
  const [metric, setMetric] = useState<MetricKey>("errorRate");
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const urlHydrated = useRef(false);
  const copyTimer = useRef<number | null>(null);

  const latest = initialData.catalog.latest;
  const defaultTo = latest;
  const defaultFrom = addDays(defaultTo, -(DEFAULT_RANGE_DAYS - 1));

  function syncUrl(next: { service: string; from: string; to: string }) {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (next.service === "all") {
      url.searchParams.delete("service");
    } else {
      url.searchParams.set("service", next.service);
    }
    if (next.from === defaultFrom && next.to === defaultTo) {
      url.searchParams.delete("from");
      url.searchParams.delete("to");
    } else {
      url.searchParams.set("from", next.from);
      url.searchParams.set("to", next.to);
    }
    if ([...url.searchParams.keys()].length === 0) url.search = "";
    window.history.replaceState(null, "", url);
  }

  function applyFilters(next: FilterInput, updateUrl = true) {
    const nextService = next.service ?? service;
    const nextFrom = next.from ?? from;
    const nextTo = next.to ?? to;

    try {
      const nextData = buildDashboard(rawDataset, {
        service: nextService,
        from: nextFrom,
        to: nextTo,
      });
      setData(nextData);
      setService(nextData.query.service);
      setFrom(nextData.query.from);
      setTo(nextData.query.to);
      setError(null);
      setCopied(false);
      if (updateUrl) syncUrl(nextData.query);
    } catch (caught) {
      setError(
        caught instanceof QueryError
          ? caught.message
          : "The view could not be built.",
      );
    }
  }

  useEffect(() => {
    if (urlHydrated.current) return;
    urlHydrated.current = true;
    const params = new URLSearchParams(window.location.search);
    if ([...params.keys()].length === 0) return;

    const nextService = params.get("service") ?? initialData.query.service;
    const nextFrom = params.get("from") ?? initialData.query.from;
    const nextTo = params.get("to") ?? initialData.query.to;
    if (
      nextService === initialData.query.service &&
      nextFrom === initialData.query.from &&
      nextTo === initialData.query.to
    ) {
      return;
    }

    // Runs once on mount so a static GitHub Pages build can honor a shared
    // link without a server.
    applyFilters(
      { service: nextService, from: nextFrom, to: nextTo },
      false,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
    };
  }, []);

  const presets = [7, 14, 30] as const;
  const isDefaultView =
    data.query.service === "all" &&
    data.query.from === defaultFrom &&
    data.query.to === defaultTo;

  function applyPreset(days: number) {
    applyFilters({ from: addDays(latest, -(days - 1)), to: latest });
  }

  function changeFrom(next: string) {
    if (!next) return;
    applyFilters({ from: next, to: next > to ? next : to });
  }

  function changeTo(next: string) {
    if (!next) return;
    applyFilters({ to: next, from: next < from ? next : from });
  }

  function resetView() {
    setMetric("errorRate");
    applyFilters({ service: "all", from: defaultFrom, to: defaultTo });
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Could not copy the link. Copy it from the address bar.");
    }
  }

  const previous = data.query.previous;
  const comparison = previous
    ? `vs prior ${data.query.days} days`
    : "No earlier period to compare";
  const errorComparison =
    previous && data.kpis.errorRate.previous !== null
      ? `${comparison} · was ${formatPercent(data.kpis.errorRate.previous)}`
      : comparison;
  const p95Comparison =
    previous && data.kpis.p95.previous !== null
      ? `${comparison} · was ${formatMs(data.kpis.p95.previous)}`
      : comparison;
  const costComparison =
    previous && data.kpis.cost.previous !== null
      ? `${comparison} · was ${formatCurrency(data.kpis.cost.previous, 0)}`
      : comparison;
  const comparisonTitle = previous
    ? `Compared with ${formatRange(previous.from, previous.to)}`
    : undefined;

  const worstP95 = [...data.serviceRows]
    .filter((row) => row.days > 0 && row.p95 !== null)
    .sort((a, b) => (b.p95 ?? 0) - (a.p95 ?? 0))[0];

  const p95Context =
    data.kpis.p95.sampleCount === 0
      ? "No p95 values in this range"
      : data.query.service === "all"
        ? `Median of ${formatInt(
            data.kpis.p95.sampleCount,
          )} service-day values` +
          (worstP95
            ? ` · slowest: ${worstP95.name} at ${formatMs(worstP95.p95)}`
            : "")
        : `Median of ${formatInt(
            data.kpis.p95.sampleCount,
          )} daily p95 values`;

  const spendContext = `${formatInt(data.query.days)} days · estimated${
    data.quality.counts.negativeCosts > 0 ? "; credits included" : ""
  }`;

  const serviceLabel =
    data.query.service === "all" ? "All services" : data.query.service;

  return (
    <main className="mx-auto w-full max-w-7xl px-4 pb-16 pt-7 sm:px-6 sm:pt-9 lg:px-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent text-surface shadow-sm">
            <PulseMark />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-semibold tracking-[-0.02em] sm:text-xl">
                Service Pulse
              </h1>
              <span className="rounded-full border border-line bg-surface px-2 py-0.5 text-[10px] font-medium text-muted">
                30-day snapshot
              </span>
              {STATIC_EXPORT ? (
                <span
                  className="rounded-full border border-line bg-surface px-2 py-0.5 text-[10px] font-medium text-muted"
                  title="This GitHub Pages build computes filters in your browser. The queryable API runs with ./run.sh."
                >
                  static demo
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 text-xs text-muted sm:text-sm">
              Error rate, latency and spend for eight production services.
            </p>
          </div>
        </div>

        <div className="hidden text-right sm:block">
          <div className="text-xs font-medium text-ink">
            Data through {formatDateLong(data.catalog.latest)}
          </div>
          <div className="mt-1 flex items-center justify-end gap-2 text-[11px] text-muted">
            <a
              href="#data-quality"
              className="inline-flex items-center gap-1.5 underline-offset-4 hover:text-ink hover:underline"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  data.quality.counts.conflicts +
                    data.quality.counts.gaps +
                    data.quality.counts.relabeled >
                  0
                    ? "bg-warn"
                    : "bg-good"
                }`}
              />
              Data quality · {data.quality.adjustments.length}
            </a>
            <span aria-hidden="true">·</span>
            {STATIC_EXPORT ? (
              <a
                href={REPO_URL}
                target="_blank"
                rel="noreferrer"
                className="underline-offset-4 hover:text-ink hover:underline"
              >
                source
              </a>
            ) : (
              <a
                href="/api/dashboard"
                className="font-mono underline-offset-4 hover:text-ink hover:underline"
              >
                /api
              </a>
            )}
          </div>
        </div>
      </header>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted sm:hidden">
        <span>Data through {formatDateLong(data.catalog.latest)}</span>
        <a href="#data-quality" className="underline underline-offset-4">
          Data quality · {data.quality.adjustments.length}
        </a>
        {STATIC_EXPORT ? (
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-4"
          >
            source
          </a>
        ) : (
          <a
            href="/api/dashboard"
            className="font-mono underline underline-offset-4"
          >
            /api
          </a>
        )}
      </div>

      <section
        className="card mt-5 p-3 sm:p-4"
        aria-label="Dashboard filters"
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex flex-wrap items-end gap-3">
            <label className={fieldLabel}>
              Service
              <span className="relative mt-1 block">
                <select
                  value={service}
                  onChange={(event) =>
                    applyFilters({ service: event.target.value })
                  }
                  className={`${fieldControl} min-w-[178px] appearance-none pr-8`}
                >
                  <option value="all">All services</option>
                  {data.catalog.services.map((item) => (
                    <option key={item.name} value={item.name}>
                      {item.name}
                    </option>
                  ))}
                </select>
                <ChevronDown />
              </span>
            </label>

            <label className={fieldLabel}>
              From
              <input
                type="date"
                value={from}
                min={data.catalog.from}
                max={data.catalog.to}
                onChange={(event) => changeFrom(event.target.value)}
                className={`${fieldControl} block min-w-[142px]`}
              />
            </label>

            <label className={fieldLabel}>
              To
              <input
                type="date"
                value={to}
                min={data.catalog.from}
                max={data.catalog.to}
                onChange={(event) => changeTo(event.target.value)}
                className={`${fieldControl} block min-w-[142px]`}
              />
            </label>

            {service !== "all" ? (
              <button
                type="button"
                onClick={() => applyFilters({ service: "all" })}
                className="mb-0.5 inline-flex h-9 items-center gap-1 rounded-lg border border-line bg-surface px-3 text-xs font-medium text-muted transition-colors hover:border-line-strong hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
              >
                Clear focus
                <span aria-hidden="true" className="text-sm leading-none">
                  ×
                </span>
              </button>
            ) : null}
          </div>

          <div className="flex items-center justify-between gap-3 lg:justify-end">
            <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
              Quick range
            </span>
            <div
              className="inline-flex rounded-lg border border-line bg-surface-2 p-0.5"
              role="group"
              aria-label="Quick date range"
            >
              {presets.map((days) => {
                const presetFrom = addDays(latest, -(days - 1));
                const isActive =
                  data.query.from === presetFrom && data.query.to === latest;
                return (
                  <button
                    key={days}
                    type="button"
                    onClick={() => applyPreset(days)}
                    aria-pressed={isActive}
                    className={`rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${
                      isActive
                        ? "bg-surface text-ink shadow-[0_1px_2px_rgb(16_24_40/0.08)]"
                        : "text-muted hover:text-ink"
                    }`}
                  >
                    {days}d
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-line pt-2.5 text-[11px] text-muted">
          <span>
            Showing{" "}
            <span className="font-medium text-ink">
              {formatRange(data.query.from, data.query.to)}
            </span>{" "}
            · {data.query.days} {data.query.days === 1 ? "day" : "days"}
          </span>
          {previous ? (
            <span title={comparisonTitle}>
              compared with {formatRange(previous.from, previous.to)}
            </span>
          ) : (
            <span>no earlier period available</span>
          )}
          <div
            className="ml-auto flex items-center gap-1"
            aria-live="polite"
          >
            <button
              type="button"
              onClick={copyLink}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-muted transition-colors hover:bg-surface-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              {copied ? (
                <svg
                  aria-hidden="true"
                  viewBox="0 0 12 12"
                  className="h-3 w-3 text-good"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="m2.5 6.2 2.3 2.3 4.7-5" />
                </svg>
              ) : (
                <svg
                  aria-hidden="true"
                  viewBox="0 0 12 12"
                  className="h-3 w-3"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="4" y="4" width="5.5" height="5.5" rx="1" />
                  <path d="M8 4V3.2A1.2 1.2 0 0 0 6.8 2H3.2A1.2 1.2 0 0 0 2 3.2v3.6A1.2 1.2 0 0 0 3.2 8H4" />
                </svg>
              )}
              {copied ? "Copied" : "Copy link"}
            </button>
            {!isDefaultView ? (
              <button
                type="button"
                onClick={resetView}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-muted transition-colors hover:bg-surface-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
              >
                Reset
              </button>
            ) : null}
          </div>
        </div>
      </section>

      {error ? (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger"
        >
          <span>
            <span className="font-medium">Could not apply that view.</span>{" "}
            {error}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetView}
              className="rounded-md border border-danger/30 bg-surface px-2.5 py-1 text-xs font-medium text-danger hover:bg-danger-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/40"
            >
              Reset filters
            </button>
            <button
              type="button"
              onClick={() => setError(null)}
              className="rounded-md px-2 py-1 text-xs font-medium text-danger hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/40"
            >
              Dismiss
            </button>
          </div>
        </div>
      ) : null}

      <section className="mt-8" aria-labelledby="morning-brief-heading">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2
              id="morning-brief-heading"
              className="text-sm font-semibold tracking-[-0.01em]"
            >
              Morning brief
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Latest 7 days vs prior 7 · all services · generated from the
              cleaned data
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2 py-1 text-[10px] font-medium text-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" />
            {data.insights.length}{" "}
            {data.insights.length === 1 ? "signal" : "signals"}
          </span>
        </div>

        <div className="mt-3 flex flex-col gap-3 md:flex-row">
          {data.insights.map((insight) => (
            <InsightCard
              key={insight.id}
              insight={insight}
              focusedService={service}
              onFocus={(name) => applyFilters({ service: name })}
            />
          ))}
          {data.insights.length === 0 ? (
            <div className="card flex-1 p-5 text-sm text-muted">
              No notable week-over-week movement in the current data.
            </div>
          ) : null}
        </div>
      </section>

      <section className="mt-8" aria-labelledby="headlines-heading">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2
              id="headlines-heading"
              className="text-sm font-semibold tracking-[-0.01em]"
            >
              Headlines
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              {data.query.service === "all"
                ? "Fleet totals"
                : `Focused on ${data.query.service}`}{" "}
              · {formatRange(data.query.from, data.query.to)}
            </p>
          </div>
          <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted">
            {serviceLabel}
          </span>
        </div>

        <div className="mt-3 grid gap-3 md:grid-cols-3">
          <KpiCard
            label="Error rate"
            value={formatPercent(data.kpis.errorRate.value)}
            deltaValue={data.kpis.errorRate.deltaPp}
            deltaKind="pp"
            context={
              data.kpis.requests.value === 0
                ? "No requests in this range"
                : `${formatInt(
                    data.kpis.errors.value,
                  )} errors across ${formatCompact(
                    data.kpis.requests.value,
                  )} requests`
            }
            hint="Total errors ÷ total requests in the selected range. The change is shown in percentage points versus the preceding range of equal length."
            comparison={errorComparison}
            sparkline={data.series.map((point) => point.errorRate)}
            sparkTone={sparkTone(data.kpis.errorRate.deltaPp, 0.05)}
          />
          <KpiCard
            label="Median p95"
            value={formatMs(data.kpis.p95.value)}
            deltaValue={data.kpis.p95.deltaPct}
            deltaKind="pct"
            context={p95Context}
            hint="Median of per-service daily p95 values in the selected range. This is a typical value, not a traffic-weighted fleet percentile; the table shows each service."
            comparison={p95Comparison}
            sparkline={data.series.map((point) => point.p95)}
            sparkTone={sparkTone(data.kpis.p95.deltaPct, 10)}
          />
          <KpiCard
            label="Spend"
            value={formatCurrency(data.kpis.cost.value, 0)}
            deltaValue={data.kpis.cost.deltaPct}
            deltaKind="pct"
            context={spendContext}
            hint="Sum of daily estimated cost in the selected range. Negative daily cost is kept in the total as a credit or refund."
            comparison={costComparison}
            sparkline={data.series.map((point) => point.cost)}
            sparkTone={sparkTone(data.kpis.cost.deltaPct, 10)}
          />
        </div>
      </section>

      <section
        className="card mt-8 overflow-hidden"
        aria-labelledby="trend-heading"
      >
        <div className="flex flex-col gap-3 border-b border-line px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div>
            <h2
              id="trend-heading"
              className="text-sm font-semibold tracking-[-0.01em]"
            >
              Daily trend
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              {metricDescription(metric, data.query.service)}
            </p>
          </div>
          <div
            className="inline-flex flex-wrap gap-1 rounded-lg border border-line bg-surface-2 p-0.5"
            role="group"
            aria-label="Chart metric"
          >
            {METRICS.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setMetric(option)}
                aria-pressed={metric === option}
                className={`rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${
                  metric === option
                    ? "bg-surface text-ink shadow-[0_1px_2px_rgb(16_24_40/0.08)]"
                    : "text-muted hover:text-ink"
                }`}
              >
                {METRIC_LABELS[option]}
              </button>
            ))}
          </div>
        </div>

        <div className="px-1.5 pb-2 pt-4 sm:px-3">
          <TrendChart
            series={data.series}
            metric={metric}
            service={data.query.service}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2.5 text-[11px] text-muted sm:px-5">
          <span>
            {formatRange(data.query.from, data.query.to)} ·{" "}
            {data.query.days} {data.query.days === 1 ? "day" : "days"}
          </span>
          <span className="hidden sm:inline">
            Hover a point for exact values
          </span>
        </div>
      </section>

      <section
        className="card mt-8 overflow-hidden"
        aria-labelledby="services-heading"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-4 sm:px-5">
          <div>
            <h2
              id="services-heading"
              className="text-sm font-semibold tracking-[-0.01em]"
            >
              Services
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Range metrics for all services. Select a service name to focus
              the headline metrics.
            </p>
          </div>
          {service !== "all" ? (
            <button
              type="button"
              onClick={() => applyFilters({ service: "all" })}
              className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-1 text-[11px] font-medium text-accent transition-colors hover:bg-accent-soft/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              Focused: {service}
              <span aria-hidden="true" className="text-sm leading-none">
                ×
              </span>
            </button>
          ) : null}
        </div>

        <ServiceTable
          rows={data.serviceRows}
          focused={service}
          onFocus={(name) => applyFilters({ service: name })}
        />

        <div className="border-t border-line px-4 py-2.5 text-[11px] text-muted sm:px-5">
          Changes compare the selected range with the equal-length period
          before it. Sparklines show daily error rate.
        </div>
      </section>

      <QualityPanel quality={data.quality} />

      <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5 text-[11px] text-muted">
        <span>
          Service Pulse · Next.js + Tailwind CSS · {data.quality.counts.clean}{" "}
          cleaned records
        </span>
        <span className="flex items-center gap-2">
          {STATIC_EXPORT ? (
            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="underline-offset-4 hover:text-ink hover:underline"
            >
              Static demo · API in the local build
            </a>
          ) : (
            <a
              href="/api/dashboard"
              className="font-mono underline-offset-4 hover:text-ink hover:underline"
            >
              /api/dashboard
            </a>
          )}
          <span aria-hidden="true">·</span>
          <span>
            Snapshot {formatRange(data.catalog.from, data.catalog.to)}
          </span>
        </span>
      </footer>
    </main>
  );
}
