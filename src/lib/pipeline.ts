import type {
  Adjustment,
  AdjustmentType,
  CleanRow,
  DashboardResponse,
  Insight,
  Kpis,
  QualityReport,
  SeriesPoint,
  ServiceMeta,
  ServiceRow,
} from "./types";
import {
  addDays,
  daysInclusive,
  eachDay,
  formatCurrency,
  formatCompact,
  formatInt,
  formatMs,
  formatPercent,
  formatSignedPercent,
  formatSignedPp,
  isIsoDate,
} from "./format";

const SOURCE = {
  file: "data/service-usage.json",
  url: "https://hiring.safeai.global/datasets/service-usage.json",
} as const;

const DEFAULT_RANGE_DAYS = 14;
const MAX_RANGE_DAYS = 366;

/**
 * A record is only reassigned to a different service when all three hold:
 *  - exactly one recurring service has no record on that date,
 *  - the row's region matches that service's usual region,
 *  - its request volume is within ~4x of the missing service's median and at
 *    least 2x closer (on a log scale) than the service it was labelled with.
 * These thresholds are intentionally conservative: when evidence is weak we
 * drop the conflicting row and say so instead of guessing.
 */
const RELABEL_MAX_LOG_DISTANCE = 0.6;
const RELABEL_MARGIN = 0.3;

export class QueryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QueryError";
  }
}

type ParsedRow = {
  date: string;
  service: string;
  key: string;
  region: string;
  requests: number;
  errors: number;
  p95: number | null;
  cost: number;
};

type ServiceGroup = {
  key: string;
  name: string;
  region: string;
  rows: ParsedRow[];
  dates: Set<string>;
  recurring: boolean;
  medianRequests: number | null;
};

type Summary = {
  rows: number;
  requests: number;
  errors: number;
  errorRate: number | null;
  p95: number | null;
  p95Samples: number;
  cost: number;
};

export type PreparedData = {
  rows: CleanRow[];
  catalog: ServiceMeta[];
  quality: QualityReport;
  available: { from: string; to: string; latest: string } | null;
};

export type DashboardInput = {
  service?: string | null;
  from?: string | null;
  to?: string | null;
};

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function normalizeLabel(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

function readFiniteNumber(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function readRequiredCount(value: unknown): number | null {
  const number = readFiniteNumber(value);
  if (number === null || !Number.isInteger(number) || number < 0) {
    return null;
  }
  return number;
}

function parseRow(
  value: unknown,
  index: number,
  adjustments: Adjustment[],
): ParsedRow | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    adjustments.push({
      type: "invalid",
      severity: "warning",
      date: null,
      service: null,
      message: `Skipped source row ${index + 1}: expected a JSON object.`,
    });
    return null;
  }

  const source = value as Record<string, unknown>;
  const date = isIsoDate(source.date) ? source.date : null;
  const service =
    typeof source.service === "string" ? normalizeLabel(source.service) : "";
  const region =
    typeof source.region === "string" && source.region.trim() !== ""
      ? normalizeLabel(source.region)
      : "unknown";

  const requests = readRequiredCount(source.requests);
  const errors = readRequiredCount(source.errors);

  let p95: number | null = null;
  let p95IsValid = true;
  const rawP95 = source.p95_ms;
  const p95IsBlank =
    rawP95 === null ||
    rawP95 === undefined ||
    (typeof rawP95 === "string" && rawP95.trim() === "");
  if (!p95IsBlank) {
    const parsedP95 = readFiniteNumber(rawP95);
    if (parsedP95 === null || parsedP95 < 0) {
      p95IsValid = false;
    } else {
      p95 = parsedP95;
    }
  }

  const cost = readFiniteNumber(source.cost_usd);

  const reasons: string[] = [];
  if (date === null) reasons.push("date must be a real YYYY-MM-DD date");
  if (service === "") reasons.push("service must be a non-empty string");
  if (requests === null) {
    reasons.push("requests must be a non-negative integer");
  }
  if (errors === null) {
    reasons.push("errors must be a non-negative integer");
  }
  if (!p95IsValid) {
    reasons.push("p95_ms must be a non-negative number or null");
  }
  if (cost === null) reasons.push("cost_usd must be a finite number");

  if (reasons.length > 0) {
    adjustments.push({
      type: "invalid",
      severity: "warning",
      date,
      service: service || null,
      message: `Skipped source row ${index + 1}: ${reasons.join("; ")}.`,
    });
    return null;
  }

  if (
    date === null ||
    service === "" ||
    requests === null ||
    errors === null ||
    cost === null
  ) {
    return null;
  }

  return {
    date,
    service,
    key: service.toLocaleLowerCase("en-US"),
    region,
    requests,
    errors,
    p95,
    cost,
  };
}

function rowFingerprint(row: ParsedRow): string {
  return [
    row.date,
    row.key,
    row.region.toLocaleLowerCase("en-US"),
    row.requests,
    row.errors,
    row.p95 ?? "null",
    row.cost,
  ].join("|");
}

function buildGroups(rows: ParsedRow[]): Map<string, ServiceGroup> {
  const groups = new Map<string, ServiceGroup>();

  for (const row of rows) {
    let group = groups.get(row.key);
    if (!group) {
      group = {
        key: row.key,
        name: row.service,
        region: row.region,
        rows: [],
        dates: new Set<string>(),
        recurring: false,
        medianRequests: null,
      };
      groups.set(row.key, group);
    }
    group.rows.push(row);
    group.dates.add(row.date);
  }

  for (const group of groups.values()) {
    const spellings = new Map<string, number>();
    const regions = new Map<string, number>();
    for (const row of group.rows) {
      spellings.set(row.service, (spellings.get(row.service) ?? 0) + 1);
      regions.set(row.region, (regions.get(row.region) ?? 0) + 1);
    }
    group.name = [...spellings.entries()].sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
    )[0][0];
    group.region = [...regions.entries()].sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
    )[0][0];
    group.recurring = group.dates.size >= 2;
    group.medianRequests = median(group.rows.map((row) => row.requests));
  }

  return groups;
}

function toCleanRow(row: ParsedRow, service: string): CleanRow {
  return {
    date: row.date,
    service,
    region: row.region,
    requests: row.requests,
    errors: row.errors,
    p95: row.p95,
    cost: row.cost,
  };
}

function sameCleanValues(a: CleanRow, b: ParsedRow): boolean {
  return (
    a.date === b.date &&
    a.region.toLocaleLowerCase("en-US") === b.region.toLocaleLowerCase("en-US") &&
    a.requests === b.requests &&
    a.errors === b.errors &&
    a.p95 === b.p95 &&
    a.cost === b.cost
  );
}

function findReassignment(
  row: ParsedRow,
  collisionKey: string,
  occupied: Map<string, CleanRow>,
  expectedKeysOnDate: Set<string>,
  groups: Map<string, ServiceGroup>,
  coreKeys: Set<string>,
): { key: string; message: string } | null {
  if (row.requests <= 0 || !coreKeys.has(row.key)) return null;

  const missing = [...coreKeys]
    .filter((key) => !expectedKeysOnDate.has(key) && !occupied.has(key))
    .map((key) => groups.get(key))
    .filter((group): group is ServiceGroup => Boolean(group))
    .filter((group) => {
      if (group.medianRequests === null || group.medianRequests <= 0) {
        return false;
      }
      return (
        row.region === "unknown" ||
        group.region === "unknown" ||
        group.region.toLocaleLowerCase("en-US") ===
          row.region.toLocaleLowerCase("en-US")
      );
    });

  if (missing.length === 0) return null;

  const rowLog = Math.log10(row.requests);
  const collisionGroup = groups.get(collisionKey);
  if (!collisionGroup) return null;

  const collisionMedian = median(
    collisionGroup.rows
      .filter((candidate) => candidate.date !== row.date)
      .map((candidate) => candidate.requests),
  );
  const collisionDistance =
    collisionMedian !== null && collisionMedian > 0
      ? Math.abs(rowLog - Math.log10(collisionMedian))
      : Number.POSITIVE_INFINITY;

  const candidates: {
    group: ServiceGroup;
    median: number;
    distance: number;
  }[] = [];
  for (const group of missing) {
    const groupMedian = median(
      group.rows
        .filter((candidate) => candidate.date !== row.date)
        .map((candidate) => candidate.requests),
    );
    if (groupMedian === null || groupMedian <= 0) continue;
    candidates.push({
      group,
      median: groupMedian,
      distance: Math.abs(rowLog - Math.log10(groupMedian)),
    });
  }
  candidates.sort((a, b) => a.distance - b.distance);

  const best = candidates[0];
  if (!best) return null;

  const strongMatch =
    best.distance <= RELABEL_MAX_LOG_DISTANCE &&
    best.distance + RELABEL_MARGIN < collisionDistance;
  if (!strongMatch) return null;

  const collisionPart =
    collisionMedian !== null
      ? ` rather than ${collisionGroup.name}'s ~${formatInt(
          collisionMedian,
        )} median`
      : "";

  return {
    key: best.group.key,
    message:
      `Relabeled "${row.service}" on ${row.date} as ${best.group.name}: ` +
      `${best.group.name} had no record that day, and the row's ` +
      `${formatInt(row.requests)} requests are close to ` +
      `${best.group.name}'s ~${formatInt(best.median)} median` +
      `${collisionPart}.`,
  };
}

const TYPE_ORDER: Record<AdjustmentType, number> = {
  invalid: 0,
  missing_p95: 1,
  negative_cost: 2,
  duplicate: 3,
  gap: 4,
  relabeled: 5,
  conflict: 6,
};

export function prepareData(raw: unknown): PreparedData {
  const adjustments: Adjustment[] = [];
  const rawList = Array.isArray(raw) ? raw : [];

  if (!Array.isArray(raw)) {
    adjustments.push({
      type: "invalid",
      severity: "warning",
      date: null,
      service: null,
      message: "Source is not a JSON array; no records could be read.",
    });
  }

  const parsed: ParsedRow[] = [];
  rawList.forEach((item, index) => {
    const row = parseRow(item, index, adjustments);
    if (row) parsed.push(row);
  });
  const invalidRows = rawList.length - parsed.length;

  let duplicatesRemoved = 0;
  const seen = new Set<string>();
  const deduped: ParsedRow[] = [];
  for (const row of parsed) {
    const fingerprint = rowFingerprint(row);
    if (seen.has(fingerprint)) {
      duplicatesRemoved += 1;
      adjustments.push({
        type: "duplicate",
        severity: "info",
        date: row.date,
        service: row.service,
        message: `Dropped an exact duplicate: ${row.service} on ${row.date}.`,
      });
      continue;
    }
    seen.add(fingerprint);
    deduped.push(row);
  }

  const groups = buildGroups(deduped);
  const recurring = [...groups.values()].filter((group) => group.recurring);
  const coreKeys = new Set(
    (recurring.length > 0 ? recurring : [...groups.values()]).map(
      (group) => group.key,
    ),
  );

  // Which services have *any* record on each date, regardless of row order.
  // This keeps a late row from being treated as a candidate for a service
  // that simply has not been inserted yet.
  const expectedKeysByDate = new Map<string, Set<string>>();
  for (const row of deduped) {
    const keys = expectedKeysByDate.get(row.date) ?? new Set<string>();
    keys.add(row.key);
    expectedKeysByDate.set(row.date, keys);
  }

  let relabeled = 0;
  let conflicts = 0;
  const dateMap = new Map<string, Map<string, CleanRow>>();

  for (const row of deduped) {
    let day = dateMap.get(row.date);
    if (!day) {
      day = new Map<string, CleanRow>();
      dateMap.set(row.date, day);
    }

    const existing = day.get(row.key);
    if (!existing) {
      day.set(row.key, toCleanRow(row, groups.get(row.key)?.name ?? row.service));
      continue;
    }

    if (sameCleanValues(existing, row)) {
      duplicatesRemoved += 1;
      adjustments.push({
        type: "duplicate",
        severity: "info",
        date: row.date,
        service: existing.service,
        message: `Dropped a duplicate after normalising the service label: ${existing.service} on ${row.date}.`,
      });
      continue;
    }

    const reassignment = findReassignment(
      row,
      row.key,
      day,
      expectedKeysByDate.get(row.date) ?? new Set<string>(),
      groups,
      coreKeys,
    );
    if (reassignment) {
      day.set(
        reassignment.key,
        toCleanRow(row, groups.get(reassignment.key)?.name ?? reassignment.key),
      );
      relabeled += 1;
      adjustments.push({
        type: "relabeled",
        severity: "warning",
        date: row.date,
        service: reassignment.key,
        message: reassignment.message,
      });
      continue;
    }

    conflicts += 1;
    adjustments.push({
      type: "conflict",
      severity: "warning",
      date: row.date,
      service: existing.service,
      message:
        `Dropped a conflicting record for ${existing.service} on ${row.date}: ` +
        `two different rows map to the same service-day, and no missing ` +
        `service matched the row's volume closely enough to reassign it.`,
    });
  }

  const rows: CleanRow[] = [];
  for (const day of dateMap.values()) {
    rows.push(...day.values());
  }
  rows.sort((a, b) =>
    a.date === b.date
      ? a.service.localeCompare(b.service)
      : a.date.localeCompare(b.date),
  );

  const byService = new Map<string, CleanRow[]>();
  for (const row of rows) {
    const list = byService.get(row.service) ?? [];
    list.push(row);
    byService.set(row.service, list);
  }

  let missingP95 = 0;
  let negativeCosts = 0;
  let gaps = 0;

  for (const row of rows) {
    if (row.p95 === null) {
      missingP95 += 1;
      adjustments.push({
        type: "missing_p95",
        severity: "info",
        date: row.date,
        service: row.service,
        message:
          `Missing p95 for ${row.service} on ${row.date}. ` +
          `The row is kept; latency figures skip this day.`,
      });
    }
    if (row.cost < 0) {
      negativeCosts += 1;
      adjustments.push({
        type: "negative_cost",
        severity: "info",
        date: row.date,
        service: row.service,
        message:
          `Negative cost for ${row.service} on ${row.date} ` +
          `(${formatCurrency(row.cost, 2)}). Kept as a credit/refund.`,
      });
    }
  }

  const allDates = [...new Set(rows.map((row) => row.date))].sort();
  let expectedServiceDays = 0;

  for (const [service, serviceRows] of byService) {
    const first = serviceRows[0].date;
    const last = serviceRows[serviceRows.length - 1].date;
    const expected = eachDay(first, last);
    expectedServiceDays += expected.length;
    const present = new Set(serviceRows.map((row) => row.date));
    for (const date of expected) {
      if (!present.has(date)) {
        gaps += 1;
        adjustments.push({
          type: "gap",
          severity: "warning",
          date,
          service,
          message: `No record for ${service} on ${date}; the trend line shows a gap.`,
        });
      }
    }
  }

  adjustments.sort((a, b) => {
    if (a.date && b.date && a.date !== b.date) {
      return a.date.localeCompare(b.date);
    }
    if (a.date && !b.date) return -1;
    if (!a.date && b.date) return 1;
    return TYPE_ORDER[a.type] - TYPE_ORDER[b.type];
  });

  const catalog: ServiceMeta[] = [...byService.entries()]
    .map(([name, serviceRows]) => {
      const group = groups.get(name.toLocaleLowerCase("en-US"));
      return {
        name,
        region: group?.region ?? serviceRows[0].region,
        days: new Set(serviceRows.map((row) => row.date)).size,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const serviceDays = rows.length;
  const quality: QualityReport = {
    source: {
      file: SOURCE.file,
      url: SOURCE.url,
      latestDate: allDates.length ? allDates[allDates.length - 1] : null,
    },
    counts: {
      raw: rawList.length,
      clean: serviceDays,
      duplicatesRemoved,
      relabeled,
      invalidRows,
      conflicts,
      gaps,
      missingP95,
      negativeCosts,
    },
    coverage: {
      services: catalog.length,
      dates: allDates.length,
      serviceDays,
      expectedServiceDays,
      complete: serviceDays === expectedServiceDays,
    },
    adjustments,
  };

  return {
    rows,
    catalog,
    quality,
    available:
      allDates.length > 0
        ? {
            from: allDates[0],
            to: allDates[allDates.length - 1],
            latest: allDates[allDates.length - 1],
          }
        : null,
  };
}

function summarize(rows: CleanRow[]): Summary {
  const requests = sum(rows.map((row) => row.requests));
  const errors = sum(rows.map((row) => row.errors));
  const p95Values = rows
    .map((row) => row.p95)
    .filter((value): value is number => value !== null);
  return {
    rows: rows.length,
    requests,
    errors,
    errorRate: requests > 0 ? errors / requests : null,
    p95: median(p95Values),
    p95Samples: p95Values.length,
    cost: round2(sum(rows.map((row) => row.cost))),
  };
}

function percentChange(
  current: number | null,
  previous: number | null,
): number | null {
  if (
    current === null ||
    previous === null ||
    !Number.isFinite(current) ||
    !Number.isFinite(previous) ||
    previous <= 0
  ) {
    return null;
  }
  return ((current - previous) / previous) * 100;
}

function resolveService(
  requested: string | null | undefined,
  catalog: ServiceMeta[],
): string {
  const trimmed = requested?.trim() ?? "";
  if (trimmed === "" || trimmed.toLocaleLowerCase("en-US") === "all") {
    return "all";
  }
  const match = catalog.find(
    (service) =>
      service.name.toLocaleLowerCase("en-US") ===
      trimmed.toLocaleLowerCase("en-US"),
  );
  if (!match) {
    throw new QueryError(
      `Unknown service "${trimmed}". Available services: ${catalog
        .map((service) => service.name)
        .join(", ")}.`,
    );
  }
  return match.name;
}

function resolveRange(
  input: DashboardInput,
  available: { from: string; to: string; latest: string },
): { from: string; to: string; days: number } {
  const to = input.to?.trim() || available.to;
  if (!isIsoDate(to)) {
    throw new QueryError("`to` must be a date in YYYY-MM-DD format.");
  }

  let from: string;
  const requestedFrom = input.from?.trim() ?? "";
  if (requestedFrom !== "") {
    if (!isIsoDate(requestedFrom)) {
      throw new QueryError("`from` must be a date in YYYY-MM-DD format.");
    }
    from = requestedFrom;
  } else {
    const proposed = addDays(to, -(DEFAULT_RANGE_DAYS - 1));
    from =
      to === available.to && proposed < available.from
        ? available.from
        : proposed;
  }

  if (from > to) {
    throw new QueryError("`from` must be on or before `to`.");
  }

  const days = daysInclusive(from, to);
  if (days > MAX_RANGE_DAYS) {
    throw new QueryError(
      `Date range is too large; the maximum is ${MAX_RANGE_DAYS} days.`,
    );
  }

  return { from, to, days };
}

function emptySeriesPoint(date: string): SeriesPoint {
  return {
    date,
    requests: null,
    errors: null,
    errorRate: null,
    p95: null,
    cost: null,
  };
}

function buildSeries(rows: CleanRow[], dates: string[]): SeriesPoint[] {
  const byDate = new Map<string, CleanRow[]>();
  for (const row of rows) {
    const list = byDate.get(row.date) ?? [];
    list.push(row);
    byDate.set(row.date, list);
  }

  return dates.map((date) => {
    const dayRows = byDate.get(date);
    if (!dayRows || dayRows.length === 0) return emptySeriesPoint(date);
    const summary = summarize(dayRows);
    return {
      date,
      requests: summary.requests,
      errors: summary.errors,
      errorRate: summary.errorRate,
      p95: summary.p95,
      cost: summary.cost,
    };
  });
}

function buildServiceRows(
  rows: CleanRow[],
  catalog: ServiceMeta[],
  dates: string[],
  previousFrom: string,
  previousTo: string,
): ServiceRow[] {
  const rangeFrom = dates[0];
  const rangeTo = dates[dates.length - 1];
  const byService = new Map<string, CleanRow[]>();
  for (const row of rows) {
    const list = byService.get(row.service) ?? [];
    list.push(row);
    byService.set(row.service, list);
  }

  return catalog
    .map((meta) => {
      const serviceRows = byService.get(meta.name) ?? [];
      const currentRows = serviceRows.filter(
        (row) => row.date >= rangeFrom && row.date <= rangeTo,
      );
      const previousRows = serviceRows.filter(
        (row) => row.date >= previousFrom && row.date <= previousTo,
      );
      const current = summarize(currentRows);
      const previous = summarize(previousRows);
      const hasPrevious = previous.rows > 0;
      const comparable = hasPrevious && current.rows > 0;
      const byDate = new Map<string, CleanRow[]>();
      for (const row of currentRows) {
        const list = byDate.get(row.date) ?? [];
        list.push(row);
        byDate.set(row.date, list);
      }

      return {
        name: meta.name,
        region: meta.region,
        days: current.rows,
        requests: current.requests,
        errors: current.errors,
        errorRate: current.errorRate,
        p95: current.p95,
        cost: current.cost,
        previousErrorRate: hasPrevious ? previous.errorRate : null,
        errorRateDeltaPp:
          comparable &&
          current.errorRate !== null &&
          previous.errorRate !== null
            ? (current.errorRate - previous.errorRate) * 100
            : null,
        previousP95: hasPrevious ? previous.p95 : null,
        p95DeltaPct: comparable
          ? percentChange(current.p95, previous.p95)
          : null,
        requestsDeltaPct: comparable
          ? percentChange(current.requests, previous.requests)
          : null,
        costDeltaPct: comparable
          ? percentChange(current.cost, previous.cost)
          : null,
        sparkline: dates.map((date) => {
          const dayRows = byDate.get(date);
          if (!dayRows || dayRows.length === 0) return null;
          const daySummary = summarize(dayRows);
          return daySummary.errorRate;
        }),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

type WeekStat = {
  name: string;
  current: Summary;
  previous: Summary;
  errorDeltaPp: number | null;
  p95DeltaPct: number | null;
  requestsDeltaPct: number | null;
  unitCostDeltaPct: number | null;
  latestRate: number | null;
  latestP95: number | null;
};

function buildInsights(rows: CleanRow[], catalog: ServiceMeta[]): Insight[] {
  if (rows.length === 0) return [];
  const latest = rows.reduce(
    (max, row) => (row.date > max ? row.date : max),
    rows[0].date,
  );
  const lastStart = addDays(latest, -6);
  const priorStart = addDays(latest, -13);
  const priorEnd = addDays(latest, -7);
  const lastRows = rows.filter(
    (row) => row.date >= lastStart && row.date <= latest,
  );
  const priorRows = rows.filter(
    (row) => row.date >= priorStart && row.date <= priorEnd,
  );
  if (priorRows.length === 0) return [];

  const stats: WeekStat[] = catalog
    .map((meta) => {
      const currentRows = lastRows.filter((row) => row.service === meta.name);
      const previousRows = priorRows.filter((row) => row.service === meta.name);
      const current = summarize(currentRows);
      const previous = summarize(previousRows);
      if (current.rows === 0 || previous.rows === 0) return null;

      const latestRows = currentRows.filter((row) => row.date === latest);
      const latestSummary = summarize(latestRows);
      const currentUnitCost =
        current.requests > 0 && current.cost > 0
          ? (current.cost / current.requests) * 1000
          : null;
      const previousUnitCost =
        previous.requests > 0 && previous.cost > 0
          ? (previous.cost / previous.requests) * 1000
          : null;

      return {
        name: meta.name,
        current,
        previous,
        errorDeltaPp:
          current.errorRate !== null && previous.errorRate !== null
            ? (current.errorRate - previous.errorRate) * 100
            : null,
        p95DeltaPct: percentChange(current.p95, previous.p95),
        requestsDeltaPct: percentChange(current.requests, previous.requests),
        unitCostDeltaPct: percentChange(currentUnitCost, previousUnitCost),
        latestRate: latestSummary.errorRate,
        latestP95: latestSummary.p95,
      };
    })
    .filter((stat): stat is WeekStat => stat !== null);

  const insights: Insight[] = [];

  const errorCandidates = stats
    .filter(
      (stat) =>
        stat.errorDeltaPp !== null &&
        stat.errorDeltaPp >= 0.05 &&
        stat.current.requests >= 1000 &&
        stat.current.errorRate !== null &&
        stat.previous.errorRate !== null,
    )
    .sort((a, b) => (b.errorDeltaPp ?? 0) - (a.errorDeltaPp ?? 0));
  const worstError = errorCandidates[0];

  if (worstError && worstError.errorDeltaPp !== null) {
    const severity =
      worstError.errorDeltaPp >= 0.5 ||
      (worstError.current.errorRate !== null &&
        worstError.previous.errorRate !== null &&
        worstError.current.errorRate >= 0.02 &&
        worstError.current.errorRate >= worstError.previous.errorRate * 1.5)
        ? "critical"
        : "warning";
    const latencyPart =
      worstError.p95DeltaPct !== null
        ? ` p95 rose from ${formatMs(worstError.previous.p95)} to ${formatMs(
            worstError.current.p95,
          )} (${formatSignedPercent(worstError.p95DeltaPct)}).`
        : "";
    const latestPart =
      worstError.latestRate !== null
        ? ` Latest day: ${formatPercent(worstError.latestRate)} errors${
            worstError.latestP95 !== null
              ? ` and ${formatMs(worstError.latestP95)} p95`
              : ""
          }.`
        : "";
    insights.push({
      id: `degradation:${worstError.name}`,
      kind: "degradation",
      severity,
      service: worstError.name,
      title: `${worstError.name} is degrading`,
      detail:
        `Error rate rose from ${formatPercent(
          worstError.previous.errorRate,
        )} to ${formatPercent(
          worstError.current.errorRate,
        )} over the last 7 days (${formatSignedPp(
          worstError.errorDeltaPp,
        )}).` +
        latencyPart +
        latestPart,
      focusService: worstError.name,
    });
  }

  const latencyCandidates = stats
    .filter(
      (stat) =>
        stat.name !== worstError?.name &&
        stat.p95DeltaPct !== null &&
        stat.p95DeltaPct >= 20 &&
        stat.current.requests >= 1000,
    )
    .sort((a, b) => (b.p95DeltaPct ?? 0) - (a.p95DeltaPct ?? 0));
  const worstLatency = latencyCandidates[0];

  if (worstLatency && worstLatency.p95DeltaPct !== null) {
    insights.push({
      id: `latency:${worstLatency.name}`,
      kind: "latency",
      severity:
        worstLatency.p95DeltaPct >= 50 || (worstLatency.current.p95 ?? 0) >= 1000
          ? "warning"
          : "info",
      service: worstLatency.name,
      title: `Latency is rising on ${worstLatency.name}`,
      detail:
        `p95 rose from ${formatMs(worstLatency.previous.p95)} to ` +
        `${formatMs(worstLatency.current.p95)} over the last 7 days ` +
        `(${formatSignedPercent(worstLatency.p95DeltaPct)}).`,
      focusService: worstLatency.name,
    });
  }

  const fleetCurrent = summarize(lastRows);
  const fleetPrevious = summarize(priorRows);
  const fleetDeltaPp =
    fleetCurrent.errorRate !== null && fleetPrevious.errorRate !== null
      ? (fleetCurrent.errorRate - fleetPrevious.errorRate) * 100
      : null;

  if (fleetDeltaPp !== null && Math.abs(fleetDeltaPp) >= 0.05) {
    const others = stats.filter((stat) => stat.name !== worstError?.name);
    const maxOtherDelta =
      others.length > 0
        ? Math.max(
            ...others.map((stat) => Math.abs(stat.errorDeltaPp ?? 0)),
          )
        : 0;
    const direction = fleetDeltaPp > 0 ? "up" : "down";
    const cause =
      worstError && fleetDeltaPp > 0
        ? `The increase is concentrated in ${worstError.name}; the other ${
            others.length
          } services stayed within ${maxOtherDelta.toFixed(2)} pp.`
        : `Across all services, the error rate moved from ${formatPercent(
            fleetPrevious.errorRate,
          )} to ${formatPercent(fleetCurrent.errorRate)}.`;
    insights.push({
      id: "fleet:error-rate",
      kind: "fleet",
      severity: "info",
      service: null,
      title: `Fleet error rate is ${direction} ${Math.abs(fleetDeltaPp).toFixed(
        2,
      )} pp`,
      detail: cause,
      focusService: null,
    });
  }

  const volumeCandidates = stats
    .filter(
      (stat) =>
        stat.requestsDeltaPct !== null &&
        stat.requestsDeltaPct >= 10 &&
        stat.current.requests >= 10000,
    )
    .sort((a, b) => (b.requestsDeltaPct ?? 0) - (a.requestsDeltaPct ?? 0));
  const topVolume = volumeCandidates[0];

  if (
    topVolume &&
    topVolume.requestsDeltaPct !== null &&
    (topVolume.unitCostDeltaPct === null ||
      Math.abs(topVolume.unitCostDeltaPct) < 15)
  ) {
    const unitPhrase =
      topVolume.unitCostDeltaPct === null
        ? "Cost per 1,000 requests could not be compared."
        : Math.abs(topVolume.unitCostDeltaPct) <= 2
          ? "Cost per 1,000 requests stayed essentially flat."
          : `Cost per 1,000 requests changed ${formatSignedPercent(
              topVolume.unitCostDeltaPct,
            )}.`;
    const spendChange = percentChange(
      topVolume.current.cost,
      topVolume.previous.cost,
    );
    const spendPhrase =
      spendChange === null
        ? "Spend could not be compared"
        : `Spend moved ${formatSignedPercent(spendChange)}`;
    insights.push({
      id: `volume:${topVolume.name}`,
      kind: "volume",
      severity: "info",
      service: topVolume.name,
      title: `${topVolume.name} traffic is up ${topVolume.requestsDeltaPct.toFixed(
        1,
      )}%`,
      detail:
        `Requests rose from ${formatCompact(
          topVolume.previous.requests,
        )} to ${formatCompact(topVolume.current.requests)} week over week. ` +
        `${spendPhrase}; ${unitPhrase}`,
      focusService: topVolume.name,
    });
  }

  if (insights.length === 0) {
    const maxError = Math.max(
      ...stats.map((stat) => Math.abs(stat.errorDeltaPp ?? 0)),
      0,
    );
    const maxP95 = Math.max(
      ...stats.map((stat) => Math.abs(stat.p95DeltaPct ?? 0)),
      0,
    );
    insights.push({
      id: "steady:all",
      kind: "steady",
      severity: "good",
      service: null,
      title: "All services are steady",
      detail:
        `No service moved its error rate by more than ${maxError.toFixed(
          2,
        )} pp or its p95 by more than ${maxP95.toFixed(
          1,
        )}% over the last 7 days.`,
      focusService: null,
    });
  }

  return insights.slice(0, 3);
}

export function buildDashboard(
  raw: unknown,
  input: DashboardInput = {},
): DashboardResponse {
  const prepared = prepareData(raw);
  if (prepared.rows.length === 0 || !prepared.available) {
    throw new QueryError("No usable records were found in the dataset.");
  }

  const available = prepared.available;
  const service = resolveService(input.service, prepared.catalog);
  const range = resolveRange(input, available);
  const previousTo = addDays(range.from, -1);
  const previousFrom = addDays(previousTo, -(range.days - 1));

  const scopedRows =
    service === "all"
      ? prepared.rows
      : prepared.rows.filter((row) => row.service === service);
  const rangeRows = scopedRows.filter(
    (row) => row.date >= range.from && row.date <= range.to,
  );
  const previousRows = scopedRows.filter(
    (row) => row.date >= previousFrom && row.date <= previousTo,
  );
  const hasPrevious = previousRows.length > 0;

  const current = summarize(rangeRows);
  const previous = summarize(previousRows);
  const dates = eachDay(range.from, range.to);

  const kpis: Kpis = {
    requests: {
      value: current.requests,
      previous: hasPrevious ? previous.requests : null,
      deltaPct: hasPrevious
        ? percentChange(current.requests, previous.requests)
        : null,
    },
    errors: {
      value: current.errors,
      previous: hasPrevious ? previous.errors : null,
      deltaPct: hasPrevious
        ? percentChange(current.errors, previous.errors)
        : null,
    },
    errorRate: {
      value: current.errorRate,
      previous: hasPrevious ? previous.errorRate : null,
      deltaPp:
        hasPrevious &&
        current.errorRate !== null &&
        previous.errorRate !== null
          ? (current.errorRate - previous.errorRate) * 100
          : null,
    },
    p95: {
      value: current.p95,
      previous: hasPrevious ? previous.p95 : null,
      deltaPct: hasPrevious
        ? percentChange(current.p95, previous.p95)
        : null,
      sampleCount: current.p95Samples,
    },
    cost: {
      value: current.cost,
      previous: hasPrevious ? previous.cost : null,
      deltaPct: hasPrevious
        ? percentChange(current.cost, previous.cost)
        : null,
    },
  };

  return {
    catalog: {
      services: prepared.catalog,
      from: available.from,
      to: available.to,
      latest: available.latest,
    },
    query: {
      service,
      from: range.from,
      to: range.to,
      days: range.days,
      previous: hasPrevious
        ? { from: previousFrom, to: previousTo }
        : null,
    },
    kpis,
    series: buildSeries(scopedRows, dates),
    serviceRows: buildServiceRows(
      prepared.rows,
      prepared.catalog,
      dates,
      previousFrom,
      previousTo,
    ),
    insights: buildInsights(prepared.rows, prepared.catalog),
    quality: prepared.quality,
  };
}
