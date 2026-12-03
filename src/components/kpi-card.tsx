import type { ReactNode } from "react";
import DeltaBadge from "./delta-badge";
import Sparkline from "./sparkline";

type SparkTone = "accent" | "danger" | "good";

type KpiCardProps = {
  label: string;
  value: string;
  deltaValue: number | null;
  deltaKind: "pct" | "pp";
  context: string;
  hint: string;
  comparison: string;
  sparkline: (number | null)[];
  sparkTone?: SparkTone;
  icon?: ReactNode;
};

const sparkColors: Record<SparkTone, { stroke: string; fill: string }> = {
  accent: { stroke: "var(--accent)", fill: "var(--accent-wash)" },
  danger: { stroke: "var(--danger)", fill: "var(--danger-wash)" },
  good: { stroke: "var(--good)", fill: "var(--good-wash)" },
};

export default function KpiCard({
  label,
  value,
  deltaValue,
  deltaKind,
  context,
  hint,
  comparison,
  sparkline,
  sparkTone = "accent",
  icon,
}: KpiCardProps) {
  const colors = sparkColors[sparkTone];

  return (
    <article className="card flex flex-col p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {icon ? <span className="text-muted">{icon}</span> : null}
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.13em] text-muted">
            {label}
          </h3>
        </div>
        <span
          className="inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full border border-line text-[10px] font-medium text-muted"
          title={hint}
          aria-label={hint}
          role="note"
        >
          ?
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <span className="text-[30px] font-semibold leading-none tracking-[-0.025em] tabular-nums sm:text-[34px]">
          {value}
        </span>
        <DeltaBadge value={deltaValue} kind={deltaKind} />
      </div>

      <p className="mt-2 min-h-[2.25rem] text-xs leading-relaxed text-muted">
        {context}
      </p>

      <div className="mt-3">
        <Sparkline
          values={sparkline}
          height={40}
          width={300}
          stroke={colors.stroke}
          fill={colors.fill}
          className="h-10 w-full"
        />
      </div>

      <p className="mt-2 text-[11px] text-muted">{comparison}</p>
    </article>
  );
}
