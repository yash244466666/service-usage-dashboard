"use client";

import { useState } from "react";
import type { ServiceRow } from "@/lib/types";
import {
  formatCompact,
  formatCurrency,
  formatInt,
  formatMs,
  formatPercent,
} from "@/lib/format";
import DeltaBadge from "./delta-badge";
import Sparkline from "./sparkline";

type SortKey = "name" | "requests" | "errorRate" | "p95" | "cost";
type SortDir = "asc" | "desc";

type ServiceTableProps = {
  rows: ServiceRow[];
  focused: string;
  onFocus: (service: string) => void;
};

function SortIcon({
  active,
  direction,
}: {
  active: boolean;
  direction: SortDir;
}) {
  if (!active) {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 12 12"
        className="h-3 w-3 text-muted/50"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="m4 4.5 2-2 2 2M4 7.5l2 2 2-2" />
      </svg>
    );
  }
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 12 12"
      className={`h-3 w-3 text-ink ${direction === "asc" ? "rotate-180" : ""}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m3.5 7.5 2.5 2.5 2.5-2.5" />
    </svg>
  );
}

export default function ServiceTable({
  rows,
  focused,
  onFocus,
}: ServiceTableProps) {
  const [sortKey, setSortKey] = useState<SortKey>("errorRate");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [search, setSearch] = useState("");
  const needle = search.trim().toLocaleLowerCase("en-US");
  const visibleRows = needle
    ? rows.filter(
        (row) =>
          row.name.toLocaleLowerCase("en-US").includes(needle) ||
          row.region.toLocaleLowerCase("en-US").includes(needle),
      )
    : rows;

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((current) => (current === "asc" ? "desc" : "asc"));
      return;
    }
    setSortKey(key);
    setSortDir(key === "name" ? "asc" : "desc");
  }

  const sorted = [...visibleRows].sort((a, b) => {
    if (sortKey === "name") {
      const comparison = a.name.localeCompare(b.name);
      return sortDir === "asc" ? comparison : -comparison;
    }
    const left = a[sortKey];
    const right = b[sortKey];
    if (left === null && right === null) return a.name.localeCompare(b.name);
    if (left === null) return 1;
    if (right === null) return -1;
    const comparison = left - right;
    return sortDir === "asc" ? comparison : -comparison;
  });

  function headerProps(key: SortKey) {
    return {
      "aria-sort":
        sortKey === key
          ? sortDir === "asc"
            ? ("ascending" as const)
            : ("descending" as const)
          : ("none" as const),
    };
  }

  const SortHeader = ({
    label,
    shortLabel,
    keyName,
    align = "right",
    className = "",
  }: {
    label: string;
    shortLabel?: string;
    keyName: SortKey;
    align?: "left" | "right";
    className?: string;
  }) => (
    <th
      scope="col"
      {...headerProps(keyName)}
      className={`px-4 py-2.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted ${
        align === "right" ? "text-right" : "text-left"
      } ${className}`}
    >
      <button
        type="button"
        onClick={() => toggleSort(keyName)}
        className={`inline-flex items-center gap-1 whitespace-nowrap rounded-sm hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${
          sortKey === keyName ? "text-ink" : ""
        }`}
      >
        {shortLabel ? (
          <>
            <span className="sm:hidden">{shortLabel}</span>
            <span className="hidden sm:inline">{label}</span>
          </>
        ) : (
          label
        )}
        <SortIcon active={sortKey === keyName} direction={sortDir} />
      </button>
    </th>
  );

  const sparkColors = (row: ServiceRow) => {
    if (row.errorRateDeltaPp !== null && row.errorRateDeltaPp > 0.02) {
      return { stroke: "var(--danger)", fill: "var(--danger-wash)" };
    }
    if (row.errorRateDeltaPp !== null && row.errorRateDeltaPp < -0.02) {
      return { stroke: "var(--good)", fill: "var(--good-wash)" };
    }
    return { stroke: "var(--accent)", fill: "var(--accent-wash)" };
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <label className="relative flex-1 sm:max-w-[240px]">
          <span className="sr-only">Find a service in the table</span>
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          >
            <circle cx="7" cy="7" r="4.2" />
            <path d="m10.2 10.2 3 3" />
          </svg>
          <input
            type="text"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") setSearch("");
            }}
            placeholder="Find a service…"
            className="h-8 w-full rounded-lg border border-line bg-surface-2 pl-8 pr-8 text-xs text-ink outline-none transition-colors placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/30"
          />
          {search ? (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Clear service search"
              className="absolute right-1.5 top-1/2 inline-flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded text-muted hover:bg-surface hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              <span aria-hidden="true" className="text-sm leading-none">
                ×
              </span>
            </button>
          ) : null}
        </label>
        <span className="text-[11px] text-muted" aria-live="polite">
          {visibleRows.length === rows.length
            ? `${rows.length} services`
            : `${visibleRows.length} of ${rows.length} services`}
        </span>
      </div>

      {sorted.length === 0 ? (
        <div className="px-4 py-10 text-center text-sm text-muted">
          {rows.length === 0
            ? "No services have records in this range."
            : `No services match “${search.trim()}”.`}
        </div>
      ) : (
        <>
          <ul aria-label="Services" className="divide-y divide-line md:hidden">
            {sorted.map((row) => {
              const isFocused = row.name === focused;
              const hasData = row.days > 0;
              const colors = sparkColors(row);
              return (
                <li
                  key={row.name}
                  className={`px-4 py-3 ${
                    isFocused ? "bg-accent-soft" : ""
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onFocus(row.name)}
                        aria-pressed={isFocused}
                        className="flex items-center gap-2 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                      >
                        <span className="font-mono text-[13px] font-medium tracking-[-0.01em]">
                          {row.name}
                        </span>
                        {isFocused ? (
                          <span className="rounded-full bg-accent-soft px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.08em] text-accent">
                            Focused
                          </span>
                        ) : null}
                      </button>
                      <div className="mt-0.5 truncate text-[11px] text-muted">
                        {row.region} ·{" "}
                        {hasData
                          ? `${row.days} days · ${formatCompact(
                              row.requests,
                            )} req · ${formatCurrency(row.cost, 0)}`
                          : "no records"}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-sm font-medium tabular-nums">
                        {hasData ? formatPercent(row.errorRate) : "—"}
                      </div>
                      <div className="mt-0.5 flex justify-end">
                        <DeltaBadge
                          value={row.errorRateDeltaPp}
                          kind="pp"
                          variant="text"
                        />
                      </div>
                    </div>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-[11px] text-muted">
                      <span>
                        p95{" "}
                        <span className="font-medium tabular-nums text-ink">
                          {hasData ? formatMs(row.p95) : "—"}
                        </span>
                      </span>
                      <DeltaBadge
                        value={row.p95DeltaPct}
                        kind="pct"
                        variant="text"
                      />
                    </div>
                    <Sparkline
                      values={row.sparkline}
                      width={84}
                      height={22}
                      stroke={colors.stroke}
                      fill={colors.fill}
                      className="h-[22px] w-[84px] shrink-0"
                      label={`Error-rate trend for ${row.name}`}
                    />
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-sm md:min-w-[720px] lg:min-w-[820px]">
              <caption className="sr-only">
                Service metrics for the selected range. Select a service to
                focus the headline metrics.
              </caption>
              <thead className="bg-surface-2">
                <tr className="border-b border-line">
                  <SortHeader label="Service" keyName="name" align="left" />
                  <SortHeader label="Requests" keyName="requests" />
                  <SortHeader
                    label="Error rate"
                    shortLabel="Error %"
                    keyName="errorRate"
                  />
                  <SortHeader label="p95" keyName="p95" />
                  <SortHeader label="Spend" keyName="cost" />
                  <th
                    scope="col"
                    className="hidden px-4 py-2.5 text-left text-[10px] font-semibold uppercase tracking-[0.12em] text-muted lg:table-cell"
                  >
                    Error trend
                  </th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((row) => {
                  const isFocused = row.name === focused;
                  const hasData = row.days > 0;
                  const colors = sparkColors(row);

                  return (
                    <tr
                      key={row.name}
                      className={`border-b border-line/70 last:border-b-0 ${
                        isFocused ? "bg-accent-soft" : "hover:bg-surface-2"
                      }`}
                    >
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => onFocus(row.name)}
                          aria-pressed={isFocused}
                          className="group flex items-center gap-2 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                        >
                          <span className="font-mono text-[12.5px] font-medium tracking-[-0.01em]">
                            {row.name}
                          </span>
                          {isFocused ? (
                            <span className="rounded-full bg-accent-soft px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.08em] text-accent">
                              Focused
                            </span>
                          ) : (
                            <svg
                              aria-hidden="true"
                              viewBox="0 0 12 12"
                              className="h-3 w-3 text-muted opacity-0 transition-opacity group-hover:opacity-100"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <path d="M2.5 6h7M6.5 2.8 9.7 6l-3.2 3.2" />
                            </svg>
                          )}
                        </button>
                        <div className="mt-0.5 text-[11px] text-muted">
                          {row.region} ·{" "}
                          {hasData ? `${row.days} days` : "no records"}
                        </div>
                      </td>

                      <td
                        className="px-4 py-3 text-right tabular-nums"
                        title={hasData ? formatInt(row.requests) : undefined}
                      >
                        {hasData ? formatCompact(row.requests) : "—"}
                      </td>

                      <td className="px-4 py-3 text-right">
                        <div className="font-medium tabular-nums">
                          {hasData ? formatPercent(row.errorRate) : "—"}
                        </div>
                        <div className="mt-0.5 flex justify-end">
                          <DeltaBadge
                            value={row.errorRateDeltaPp}
                            kind="pp"
                            variant="text"
                          />
                        </div>
                      </td>

                      <td className="px-4 py-3 text-right">
                        <div className="tabular-nums">
                          {hasData ? formatMs(row.p95) : "—"}
                        </div>
                        <div className="mt-0.5 flex justify-end">
                          <DeltaBadge
                            value={row.p95DeltaPct}
                            kind="pct"
                            variant="text"
                          />
                        </div>
                      </td>

                      <td className="px-4 py-3 text-right">
                        <div className="tabular-nums">
                          {hasData ? formatCurrency(row.cost, 0) : "—"}
                        </div>
                        <div className="mt-0.5 flex justify-end">
                          <DeltaBadge
                            value={row.costDeltaPct}
                            kind="pct"
                            variant="text"
                          />
                        </div>
                      </td>

                      <td className="hidden px-4 py-3 lg:table-cell">
                        <Sparkline
                          values={row.sparkline}
                          width={100}
                          height={26}
                          stroke={colors.stroke}
                          fill={colors.fill}
                          className="h-6 w-[100px]"
                          label={`Error-rate trend for ${row.name}`}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
