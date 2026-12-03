"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import type { MetricKey, SeriesPoint } from "@/lib/types";
import {
  METRIC_LABELS,
  formatAxisValue,
  formatCompact,
  formatDateLong,
  formatDateShort,
  formatInt,
  formatMetricValue,
  formatPercent,
} from "@/lib/format";

const HEIGHT = 300;
const MARGIN = { top: 18, right: 18, bottom: 34, left: 58 };

type ChartPoint = {
  index: number;
  x: number;
  y: number;
  value: number;
};

type TrendChartProps = {
  series: SeriesPoint[];
  metric: MetricKey;
  service: string;
};

function metricDescription(metric: MetricKey, service: string): string {
  switch (metric) {
    case "errorRate":
      return service === "all"
        ? "Fleet error rate — total errors ÷ total requests"
        : `${service} — daily error rate`;
    case "p95":
      return service === "all"
        ? "Daily median of the services' p95 values"
        : `${service} — daily p95 latency`;
    case "cost":
      return "Estimated daily spend; credits included";
    case "requests":
      return "Daily request volume";
  }
}

function niceStep(span: number, targetCount: number): number {
  if (!Number.isFinite(span) || span <= 0) return 1;
  const rough = span / Math.max(targetCount, 1);
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const normalized = rough / magnitude;
  const step =
    normalized <= 1
      ? 1
      : normalized <= 2
        ? 2
        : normalized <= 2.5
          ? 2.5
          : normalized <= 5
            ? 5
            : 10;
  return step * magnitude;
}

function buildTicks(min: number, max: number, targetCount = 4): number[] {
  const span = Math.max(max - min, Math.abs(max) * 0.05, 1e-9);
  const step = niceStep(span, targetCount);
  const start = Math.floor(min / step) * step;
  const end = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let value = start; value <= end + step * 0.5; value += step) {
    ticks.push(Number(value.toFixed(10)));
  }
  return ticks;
}

export default function TrendChart({ series, metric, service }: TrendChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const gradientId = useId().replaceAll(":", "");

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    const measure = () => {
      const next = node.getBoundingClientRect().width;
      if (next > 0) setWidth(next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    setHoverIndex(null);
  }, [series, metric]);

  const values = series.map((point) => point[metric]);
  const numeric = values.filter(
    (value): value is number => value !== null && Number.isFinite(value),
  );
  const hasData = numeric.length > 0;

  const plotRight = Math.max(width - MARGIN.right, MARGIN.left + 40);
  const plotWidth = plotRight - MARGIN.left;
  const plotTop = MARGIN.top;
  const plotBottom = HEIGHT - MARGIN.bottom;
  const plotHeight = plotBottom - plotTop;

  const rawMin = hasData ? Math.min(...numeric) : 0;
  const rawMax = hasData ? Math.max(...numeric) : 1;
  const zoomedMetric = metric === "p95" || metric === "requests";

  let domainMin = 0;
  let domainMax = rawMax;
  if (zoomedMetric && hasData) {
    const rawSpan = Math.max(
      rawMax - rawMin,
      Math.abs(rawMax) * 0.04,
      metric === "p95" ? 2 : 1,
    );
    domainMin = Math.max(0, rawMin - rawSpan * 0.18);
    domainMax = rawMax + rawSpan * 0.18;
  } else if (metric === "cost") {
    const rawSpan = Math.max(
      rawMax - Math.min(0, rawMin),
      Math.abs(rawMax) * 0.08,
      1e-9,
    );
    domainMin = rawMin < 0 ? rawMin - rawSpan * 0.08 : 0;
    domainMax = rawMax + rawSpan * 0.12;
  } else {
    const rawSpan = Math.max(rawMax, Math.abs(rawMax) * 0.08, 1e-9);
    domainMin = 0;
    domainMax = rawMax + rawSpan * 0.12;
  }

  const tickValues = buildTicks(domainMin, domainMax, 5);
  const yMin = tickValues[0];
  const yMax = tickValues[tickValues.length - 1];
  const axisZoomed = zoomedMetric && yMin > 0;

  const xAt = (index: number) =>
    series.length <= 1
      ? MARGIN.left + plotWidth / 2
      : MARGIN.left + (index / (series.length - 1)) * plotWidth;
  const yAt = (value: number) =>
    plotTop + (1 - (value - yMin) / (yMax - yMin || 1)) * plotHeight;

  const segments: ChartPoint[][] = [];
  let current: ChartPoint[] = [];
  series.forEach((point, index) => {
    const value = point[metric];
    if (value === null || !Number.isFinite(value)) {
      if (current.length > 0) segments.push(current);
      current = [];
      return;
    }
    current.push({ index, x: xAt(index), y: yAt(value), value });
  });
  if (current.length > 0) segments.push(current);

  const linePath = (segment: ChartPoint[]) =>
    segment
      .map((point, index) => `${index === 0 ? "M" : "L"}${point.x},${point.y}`)
      .join(" ");

  const areaPath = (segment: ChartPoint[]) => {
    if (segment.length < 2) return "";
    const first = segment[0];
    const last = segment[segment.length - 1];
    return `${linePath(segment)} L${last.x},${plotBottom} L${first.x},${plotBottom} Z`;
  };

  const latestPoint =
    [...segments].reverse().find((segment) => segment.length > 0)?.at(-1) ??
    null;

  const labelCount =
    series.length === 0 ? 0 : Math.min(width < 520 ? 4 : 7, series.length);
  const labelIndexes = Array.from(
    new Set(
      labelCount <= 1
        ? [0]
        : Array.from({ length: labelCount }, (_, index) =>
            Math.round((index * (series.length - 1)) / (labelCount - 1)),
          ),
    ),
  );

  function handlePointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    if (series.length === 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const relative = event.clientX - rect.left;
    const ratio = (relative - MARGIN.left) / Math.max(plotWidth, 1);
    const index = Math.round(ratio * Math.max(series.length - 1, 0));
    setHoverIndex(Math.max(0, Math.min(series.length - 1, index)));
  }

  const hoveredPoint =
    hoverIndex !== null && hoverIndex < series.length
      ? series[hoverIndex]
      : null;
  const hoveredValue = hoveredPoint ? hoveredPoint[metric] : null;
  const hoverX =
    hoverIndex !== null && series.length > 0 ? xAt(hoverIndex) : null;

  const secondary = (point: SeriesPoint) => {
    switch (metric) {
      case "errorRate":
        return `${formatInt(point.errors)} errors · ${formatCompact(
          point.requests,
        )} requests`;
      case "p95":
        return `${formatCompact(point.requests)} requests${
          service === "all" ? " · median of services" : ""
        }`;
      case "cost":
        return `${formatCompact(point.requests)} requests · estimated`;
      case "requests":
        return `${formatInt(point.errors)} errors · ${formatPercent(
          point.errorRate,
        )} error rate`;
    }
  };

  const firstDate = series[0]?.date;
  const lastDate = series[series.length - 1]?.date;

  return (
    <div ref={containerRef} className="relative w-full">
      {width > 0 && hasData ? (
        <svg
          width={width}
          height={HEIGHT}
          viewBox={`0 0 ${width} ${HEIGHT}`}
          className="block w-full touch-pan-y select-none"
          role="img"
          aria-label={`Daily ${METRIC_LABELS[
            metric
          ].toLowerCase()} for ${
            service === "all" ? "all services" : service
          }${firstDate ? ` from ${formatDateLong(firstDate)}` : ""}${
            lastDate ? ` to ${formatDateLong(lastDate)}` : ""
          }.`}
          onPointerMove={handlePointerMove}
          onPointerDown={handlePointerMove}
          onPointerLeave={() => setHoverIndex(null)}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.17" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
            </linearGradient>
          </defs>

          {tickValues.map((tick, index) => {
            const y = yAt(tick);
            return (
              <g key={`tick-${index}`}>
                <line
                  x1={MARGIN.left}
                  x2={plotRight}
                  y1={y}
                  y2={y}
                  stroke="var(--line)"
                  strokeWidth={1}
                />
                <text
                  x={MARGIN.left - 10}
                  y={y}
                  textAnchor="end"
                  dominantBaseline="middle"
                  className="tabular-nums"
                  fill="var(--muted)"
                  fontSize={11}
                >
                  {formatAxisValue(metric, tick)}
                </text>
              </g>
            );
          })}

          {metric === "cost" && rawMin < 0 ? (
            <line
              x1={MARGIN.left}
              x2={plotRight}
              y1={yAt(0)}
              y2={yAt(0)}
              stroke="var(--line-strong)"
              strokeWidth={1}
              strokeDasharray="3 3"
            />
          ) : null}

          {segments.map((segment, index) => {
            const area = axisZoomed ? "" : areaPath(segment);
            return (
              <g key={`segment-${index}`}>
                {area ? (
                  <path d={area} fill={`url(#${gradientId})`} stroke="none" />
                ) : null}
                <path
                  d={linePath(segment)}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            );
          })}

          {latestPoint ? (
            <circle
              cx={latestPoint.x}
              cy={latestPoint.y}
              r={3.5}
              fill="var(--accent)"
              stroke="var(--surface)"
              strokeWidth={2}
            />
          ) : null}

          {hoverX !== null && hoveredPoint ? (
            <g>
              <line
                x1={hoverX}
                x2={hoverX}
                y1={plotTop}
                y2={plotBottom}
                stroke="var(--line-strong)"
                strokeWidth={1}
                strokeDasharray="3 4"
              />
              {hoveredValue !== null ? (
                <circle
                  cx={hoverX}
                  cy={yAt(hoveredValue)}
                  r={3.5}
                  fill="var(--accent)"
                  stroke="var(--surface)"
                  strokeWidth={2}
                />
              ) : null}
            </g>
          ) : null}

          {labelIndexes.map((index) => {
            const point = series[index];
            if (!point) return null;
            const x = xAt(index);
            const anchor =
              index === 0
                ? "start"
                : index === series.length - 1
                  ? "end"
                  : "middle";
            return (
              <text
                key={`label-${index}`}
                x={x}
                y={plotBottom + 21}
                textAnchor={anchor}
                fill="var(--muted)"
                fontSize={11}
              >
                {formatDateShort(point.date)}
              </text>
            );
          })}
        </svg>
      ) : width > 0 ? (
        <div className="flex h-[300px] items-center justify-center rounded-xl border border-dashed border-line bg-surface-2 text-sm text-muted">
          No records in this range. Widen the dates or choose another service.
        </div>
      ) : (
        <div className="h-[300px]" />
      )}

      {axisZoomed && hasData ? (
        <p className="mt-1 px-2 text-[10px] text-muted">
          Y-axis starts at {formatAxisValue(metric, yMin)} so the
          week-to-week change stays visible.
        </p>
      ) : null}

      {hoveredPoint && hoverX !== null ? (
        <div
          className="pointer-events-none absolute top-2 z-10 -translate-x-1/2"
          style={{
            left: Math.max(84, Math.min(width - 84, hoverX)),
          }}
        >
          <div className="chart-tooltip min-w-[168px] rounded-xl border border-line bg-surface/95 px-3 py-2 shadow-lg backdrop-blur">
            <div className="text-[11px] text-muted">
              {formatDateLong(hoveredPoint.date)}
            </div>
            <div className="mt-0.5 text-sm font-semibold tabular-nums">
              {hoveredValue === null
                ? `No ${METRIC_LABELS[metric].toLowerCase()} reported`
                : formatMetricValue(metric, hoveredValue)}
            </div>
            <div className="mt-1 text-[11px] text-muted">
              {secondary(hoveredPoint)}
            </div>
          </div>
        </div>
      ) : null}

      <p className="sr-only">{metricDescription(metric, service)}</p>
    </div>
  );
}
