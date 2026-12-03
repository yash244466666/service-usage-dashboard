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

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((current) => (current === "asc" ? "desc" : "asc"));
      return;
    }
    setSortKey(key);
    setSortDir(key === "name" ? "asc" : "desc");
  }

  const sorted = [...rows].sort((a, b) => {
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
    keyName,
    align = "right",
    className = "",
  }: {
    label: string;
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
        className={`inline-flex items-center gap-1 rounded-sm hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${
          sortKey === keyName ? "text-ink" : ""
        }`}
      >
        {label}
        <SortIcon active={sortKey === keyName} direction={sortDir} />
      </button>
    </th>
  );

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm md:min-w-[720px] lg:min-w-[820px]">
        <caption className="sr-only">
          Service metrics for the selected range. Select a service to focus the
          headline metrics.
        </caption>
        <thead className="bg-surface-2">
          <tr className="border-b border-line">
            <SortHeader label="Service" keyName="name" align="left" />
            <SortHeader
              label="Requests"
              keyName="requests"
              className="hidden md:table-cell"
            />
            <SortHeader label="Error rate" keyName="errorRate" />
            <SortHeader label="p95" keyName="p95" />
            <SortHeader
              label="Spend"
              keyName="cost"
              className="hidden md:table-cell"
            />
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
            const sparkStroke =
              row.errorRateDeltaPp !== null && row.errorRateDeltaPp > 0.02
                ? "var(--danger)"
                : row.errorRateDeltaPp !== null && row.errorRateDeltaPp < -0.02
                  ? "var(--good)"
                  : "var(--accent)";
            const sparkFill =
              row.errorRateDeltaPp !== null && row.errorRateDeltaPp > 0.02
                ? "var(--danger-wash)"
                : row.errorRateDeltaPp !== null && row.errorRateDeltaPp < -0.02
                  ? "var(--good-wash)"
                  : "var(--accent-wash)";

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
                    {hasData ? (
                      <span className="md:hidden">
                        {" "}
                        · {formatCompact(row.requests)} req ·{" "}
                        {formatCurrency(row.cost, 0)}
                      </span>
                    ) : null}
                  </div>
                </td>

                <td
                  className="hidden px-4 py-3 text-right tabular-nums md:table-cell"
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

                <td className="hidden px-4 py-3 text-right md:table-cell">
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
                    stroke={sparkStroke}
                    fill={sparkFill}
                    className="h-6 w-[100px]"
                    label={`Error-rate trend for ${row.name}`}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {sorted.length === 0 ? (
        <div className="px-4 py-10 text-center text-sm text-muted">
          No services have records in this range.
        </div>
      ) : null}
    </div>
  );
}
