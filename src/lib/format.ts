import type { MetricKey } from "./types";

const DAY_MS = 86_400_000;

const intFormatter = new Intl.NumberFormat("en-US");
const compactFormatter = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const shortDateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const longDateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const monthFormatter = new Intl.DateTimeFormat("en-GB", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function addDays(date: string, days: number): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}

export function daysInclusive(from: string, to: string): number {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  return Math.round((end - start) / DAY_MS) + 1;
}

export function eachDay(from: string, to: string): string[] {
  const days: string[] = [];
  const count = daysInclusive(from, to);
  for (let index = 0; index < count; index += 1) {
    days.push(addDays(from, index));
  }
  return days;
}

export function formatInt(value: number | null | undefined): string {
  return value == null ? "—" : intFormatter.format(Math.round(value));
}

export function formatCompact(value: number | null | undefined): string {
  return value == null ? "—" : compactFormatter.format(value);
}

export function formatCurrency(
  value: number | null | undefined,
  fractionDigits = 0,
): string {
  if (value == null) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(value);
}

/** `fraction` is 0–1, not 0–100. */
export function formatPercent(
  fraction: number | null | undefined,
  digits = 2,
): string {
  if (fraction == null) return "—";
  const value = Math.abs(fraction) < 1e-12 ? 0 : fraction * 100;
  return `${value.toFixed(digits)}%`;
}

export function formatMs(value: number | null | undefined): string {
  return value == null ? "—" : `${formatInt(value)} ms`;
}

export function formatSignedPercent(
  value: number | null | undefined,
  digits = 1,
): string {
  if (value == null) return "—";
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${Math.abs(value).toFixed(digits)}%`;
}

export function formatSignedPp(
  value: number | null | undefined,
  digits = 2,
): string {
  if (value == null) return "—";
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${Math.abs(value).toFixed(digits)} pp`;
}

export function formatDateShort(date: string): string {
  return shortDateFormatter.format(new Date(`${date}T00:00:00Z`));
}

export function formatDateLong(date: string): string {
  return longDateFormatter.format(new Date(`${date}T00:00:00Z`));
}

export function formatRange(from: string, to: string): string {
  if (from === to) return formatDateLong(from);
  const fromDate = new Date(`${from}T00:00:00Z`);
  const toDate = new Date(`${to}T00:00:00Z`);
  if (fromDate.getUTCFullYear() === toDate.getUTCFullYear()) {
    if (fromDate.getUTCMonth() === toDate.getUTCMonth()) {
      return `${fromDate.getUTCDate()}–${toDate.getUTCDate()} ${monthFormatter.format(toDate)}`;
    }
    return `${formatDateShort(from)} – ${formatDateShort(to)} ${toDate.getUTCFullYear()}`;
  }
  return `${formatDateLong(from)} – ${formatDateLong(to)}`;
}

export function formatMetricValue(
  metric: MetricKey,
  value: number | null | undefined,
  fractionDigits = 2,
): string {
  switch (metric) {
    case "errorRate":
      return formatPercent(value, fractionDigits);
    case "p95":
      return formatMs(value);
    case "cost":
      return formatCurrency(value, 0);
    case "requests":
      return formatCompact(value);
  }
}

export function formatAxisValue(metric: MetricKey, value: number): string {
  switch (metric) {
    case "errorRate":
      return formatPercent(value, Math.abs(value) < 0.01 ? 2 : 1);
    case "p95":
      return `${compactFormatter.format(value)} ms`;
    case "cost":
      return formatCurrency(value, 0);
    case "requests":
      return compactFormatter.format(value);
  }
}

export const METRIC_LABELS: Record<MetricKey, string> = {
  errorRate: "Error rate",
  p95: "p95 latency",
  cost: "Spend",
  requests: "Requests",
};
