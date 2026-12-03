import { describe, expect, it } from "vitest";
import rawData from "../data/service-usage.json";
import {
  buildDashboard,
  prepareData,
  QueryError,
} from "../src/lib/pipeline";
import { GET } from "../src/app/api/dashboard/route";
import type { CleanRow } from "../src/lib/types";

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

function serviceRows(rows: CleanRow[], service: string): CleanRow[] {
  return rows.filter((row) => row.service === service);
}

describe("source data repairs", () => {
  const prepared = prepareData(rawData);

  it("turns 241 raw rows into 240 complete service-days", () => {
    expect(prepared.quality.counts).toMatchObject({
      raw: 241,
      clean: 240,
      duplicatesRemoved: 1,
      relabeled: 1,
      invalidRows: 0,
      conflicts: 0,
      gaps: 0,
      missingP95: 2,
      negativeCosts: 1,
    });
    expect(prepared.quality.coverage).toMatchObject({
      services: 8,
      dates: 30,
      serviceDays: 240,
      expectedServiceDays: 240,
      complete: true,
    });
  });

  it("removes the exact 12 Oct payments-api duplicate", () => {
    const payments = serviceRows(prepared.rows, "payments-api");
    expect(payments).toHaveLength(30);
    expect(payments.filter((row) => row.date === "2026-10-12")).toHaveLength(1);
  });

  it("relabels the orphan Payments-API row to web-gateway using day-gap and volume evidence", () => {
    const gateway = serviceRows(prepared.rows, "web-gateway");
    expect(gateway).toHaveLength(30);
    expect(gateway.find((row) => row.date === "2026-10-19")?.requests).toBe(
      588035,
    );

    const payments = serviceRows(prepared.rows, "payments-api");
    expect(payments.find((row) => row.date === "2026-10-19")?.requests).toBe(
      95398,
    );
    expect(prepared.rows.some((row) => row.service === "Payments-API")).toBe(
      false,
    );

    const repair = prepared.quality.adjustments.find(
      (adjustment) => adjustment.type === "relabeled",
    );
    expect(repair?.message).toContain("web-gateway");
    expect(repair?.message).toContain("588,035");
  });

  it("keeps rows with missing p95 and excludes them from latency samples", () => {
    const missing = prepared.rows.filter((row) => row.p95 === null);
    expect(missing).toHaveLength(2);
    expect(
      missing.map((row) => `${row.service}:${row.date}`).sort(),
    ).toEqual(["auth-api:2026-10-15", "media-resize:2026-10-05"]);
  });

  it("keeps the negative cost as a credit and records it", () => {
    const credit = prepared.rows.find(
      (row) => row.service === "search" && row.date === "2026-10-09",
    );
    expect(credit?.cost).toBe(-130.28);
    expect(
      prepared.quality.adjustments.some(
        (adjustment) =>
          adjustment.type === "negative_cost" &&
          adjustment.message.includes("search"),
      ),
    ).toBe(true);
  });
});

describe("dashboard aggregation", () => {
  it("defaults to the latest 7 days and reconciles totals with the service table", () => {
    const dashboard = buildDashboard(rawData);
    expect(dashboard.query).toMatchObject({
      service: "all",
      from: "2026-10-24",
      to: "2026-10-30",
      days: 7,
      previous: { from: "2026-10-17", to: "2026-10-23" },
    });
    expect(dashboard.series).toHaveLength(7);
    expect(dashboard.series[0].date).toBe("2026-10-24");
    expect(dashboard.series[6].date).toBe("2026-10-30");
    expect(dashboard.catalog.services).toHaveLength(8);
    expect(dashboard.serviceRows).toHaveLength(8);

    const requests = sum(dashboard.serviceRows.map((row) => row.requests));
    const errors = sum(dashboard.serviceRows.map((row) => row.errors));
    const cost = sum(dashboard.serviceRows.map((row) => row.cost));
    expect(dashboard.kpis.requests.value).toBe(requests);
    expect(dashboard.kpis.errors.value).toBe(errors);
    expect(dashboard.kpis.errorRate.value).toBeCloseTo(errors / requests, 10);
    expect(dashboard.kpis.cost.value).toBeCloseTo(cost, 1);
    expect(dashboard.kpis.p95.sampleCount).toBe(56);

    const search = dashboard.serviceRows.find((row) => row.name === "search");
    expect(search?.errorRate).toBeCloseTo(0.02695, 4);
    expect(search?.errorRateDeltaPp).toBeCloseTo(1.8546, 3);
  });

  it("filters every headline metric by service, case-insensitively", () => {
    const focused = buildDashboard(rawData, {
      service: "Search",
      from: "2026-10-24",
      to: "2026-10-30",
    });
    expect(focused.query.service).toBe("search");
    expect(focused.kpis.requests.value).toBe(1564182);
    expect(focused.kpis.errors.value).toBe(42156);
    expect(focused.kpis.errorRate.value).toBeCloseTo(42156 / 1564182, 10);
    expect(focused.kpis.p95.value).toBe(1102);
    expect(focused.serviceRows).toHaveLength(8);
  });

  it("breaks the line where p95 is missing without dropping the row", () => {
    const dashboard = buildDashboard(rawData, {
      service: "auth-api",
      from: "2026-10-14",
      to: "2026-10-16",
    });
    expect(dashboard.series.map((point) => point.p95)).toEqual([
      92,
      null,
      102,
    ]);
    expect(dashboard.series.every((point) => point.requests !== null)).toBe(
      true,
    );
    expect(dashboard.kpis.p95.sampleCount).toBe(2);
    expect(dashboard.kpis.requests.value).toBe(
      dashboard.series.reduce((total, point) => total + (point.requests ?? 0), 0),
    );
  });

  it("surfaces the engineered search degradation and the week-over-week context", () => {
    const dashboard = buildDashboard(rawData);
    const degradation = dashboard.insights.find(
      (insight) => insight.kind === "degradation",
    );
    expect(degradation?.service).toBe("search");
    expect(degradation?.severity).toBe("critical");
    expect(degradation?.detail).toContain("0.84%");
    expect(degradation?.detail).toContain("2.70%");
    expect(
      dashboard.insights.some((insight) => insight.kind === "fleet"),
    ).toBe(true);
  });

  it("does not mistake the repaired missing day for a traffic surge", () => {
    const dashboard = buildDashboard(rawData);
    const gateway = dashboard.serviceRows.find(
      (row) => row.name === "web-gateway",
    );
    // Before the 19 Oct repair this was +21%; after it, growth is modest.
    expect(gateway?.requestsDeltaPct).toBeGreaterThan(0);
    expect(gateway?.requestsDeltaPct).toBeLessThan(10);
    expect(
      dashboard.insights.some(
        (insight) =>
          insight.kind === "volume" && insight.service === "web-gateway",
      ),
    ).toBe(false);
  });

  it("rejects bad query parameters with useful errors", () => {
    expect(() => buildDashboard(rawData, { service: "no-such-service" })).toThrow(
      QueryError,
    );
    expect(() =>
      buildDashboard(rawData, { from: "2026-10-30", to: "2026-10-01" }),
    ).toThrow(/on or before/);
    expect(() =>
      buildDashboard(rawData, { from: "not-a-date", to: "2026-10-30" }),
    ).toThrow(/YYYY-MM-DD/);
    expect(() =>
      buildDashboard(rawData, { from: "2024-01-01", to: "2026-10-30" }),
    ).toThrow(/maximum/);
  });
});

describe("defensive parsing", () => {
  it("skips invalid rows and keeps the valid ones", () => {
    const dirty = [
      rawData[0],
      rawData[1],
      rawData[2],
      { ...rawData[0], requests: -5 },
      { ...rawData[1], date: "2026-02-30" },
      { ...rawData[2], service: "   " },
      { ...rawData[3], p95_ms: "not-a-number" },
      null,
    ];
    const prepared = prepareData(dirty);
    expect(prepared.rows).toHaveLength(3);
    expect(prepared.quality.counts.invalidRows).toBe(5);
    expect(
      prepared.quality.adjustments.filter(
        (adjustment) => adjustment.type === "invalid",
      ),
    ).toHaveLength(5);
  });

  it("ignores a non-array source instead of crashing", () => {
    const prepared = prepareData({ rows: [] });
    expect(prepared.rows).toHaveLength(0);
    expect(
      prepared.quality.adjustments.some((adjustment) =>
        adjustment.message.includes("not a JSON array"),
      ),
    ).toBe(true);
    expect(() => buildDashboard({ rows: [] })).toThrow(QueryError);
  });
});

describe("API route", () => {
  it("serves a filtered dashboard and returns 400 for an unknown service", async () => {
    const response = await GET(
      new Request(
        "http://localhost/api/dashboard?service=search&from=2026-10-24&to=2026-10-30",
      ),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.query.service).toBe("search");
    expect(body.kpis.requests.value).toBe(1564182);
    expect(body.quality.counts.clean).toBe(240);

    const bad = await GET(
      new Request("http://localhost/api/dashboard?service=unknown"),
    );
    expect(bad.status).toBe(400);
    const error = await bad.json();
    expect(error.error).toContain("Unknown service");
  });
});
