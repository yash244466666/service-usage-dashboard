/**
 * Shared API types. Imported by both the server-side pipeline and the
 * browser dashboard, so this file must stay free of Node-only imports.
 */

export type MetricKey = "errorRate" | "p95" | "cost" | "requests";

export type Severity = "critical" | "warning" | "info" | "good";

export type AdjustmentType =
  | "invalid"
  | "duplicate"
  | "relabeled"
  | "conflict"
  | "gap"
  | "missing_p95"
  | "negative_cost";

export type Adjustment = {
  type: AdjustmentType;
  severity: "warning" | "info";
  date: string | null;
  service: string | null;
  message: string;
};

export type ServiceMeta = {
  name: string;
  region: string;
  days: number;
};

export type Coverage = {
  services: number;
  dates: number;
  serviceDays: number;
  expectedServiceDays: number;
  complete: boolean;
};

export type QualityReport = {
  source: {
    file: string;
    url: string;
    latestDate: string | null;
  };
  counts: {
    raw: number;
    clean: number;
    duplicatesRemoved: number;
    relabeled: number;
    invalidRows: number;
    conflicts: number;
    gaps: number;
    missingP95: number;
    negativeCosts: number;
  };
  coverage: Coverage;
  adjustments: Adjustment[];
};

export type DeltaStat = {
  value: number | null;
  previous: number | null;
  deltaPct: number | null;
};

export type Kpis = {
  requests: DeltaStat;
  errors: DeltaStat;
  errorRate: {
    value: number | null;
    previous: number | null;
    deltaPp: number | null;
  };
  p95: {
    value: number | null;
    previous: number | null;
    deltaPct: number | null;
    sampleCount: number;
  };
  cost: DeltaStat;
};

export type SeriesPoint = {
  date: string;
  requests: number | null;
  errors: number | null;
  errorRate: number | null;
  p95: number | null;
  cost: number | null;
};

export type ServiceRow = {
  name: string;
  region: string;
  days: number;
  requests: number;
  errors: number;
  errorRate: number | null;
  p95: number | null;
  cost: number;
  previousErrorRate: number | null;
  errorRateDeltaPp: number | null;
  previousP95: number | null;
  p95DeltaPct: number | null;
  requestsDeltaPct: number | null;
  costDeltaPct: number | null;
  sparkline: (number | null)[];
};

export type Insight = {
  id: string;
  kind: "degradation" | "latency" | "volume" | "fleet" | "steady";
  severity: Severity;
  service: string | null;
  title: string;
  detail: string;
  focusService: string | null;
};

export type DashboardQuery = {
  service: string;
  from: string;
  to: string;
  days: number;
  previous: { from: string; to: string } | null;
};

export type DashboardResponse = {
  catalog: {
    services: ServiceMeta[];
    from: string;
    to: string;
    latest: string;
  };
  query: DashboardQuery;
  kpis: Kpis;
  series: SeriesPoint[];
  serviceRows: ServiceRow[];
  insights: Insight[];
  quality: QualityReport;
};

/** A record after validation and service-name canonicalisation. */
export type CleanRow = {
  date: string;
  service: string;
  region: string;
  requests: number;
  errors: number;
  p95: number | null;
  cost: number;
};
