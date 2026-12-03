import type { Insight, Severity } from "@/lib/types";

type InsightCardProps = {
  insight: Insight;
  focusedService: string;
  onFocus: (service: string) => void;
};

const severityMeta: Record<
  Severity,
  { label: string; badge: string; dot: string; border: string; surface: string }
> = {
  critical: {
    label: "Action",
    badge: "bg-danger-soft text-danger",
    dot: "bg-danger",
    border: "var(--danger)",
    surface: "bg-danger-wash",
  },
  warning: {
    label: "Watch",
    badge: "bg-warn-soft text-warn",
    dot: "bg-warn",
    border: "var(--warn)",
    surface: "bg-warn-wash",
  },
  info: {
    label: "Context",
    badge: "bg-accent-soft text-accent",
    dot: "bg-accent",
    border: "var(--accent)",
    surface: "bg-surface",
  },
  good: {
    label: "All clear",
    badge: "bg-good-soft text-good",
    dot: "bg-good",
    border: "var(--good)",
    surface: "bg-surface",
  },
};

function InsightIcon({ kind, severity }: { kind: Insight["kind"]; severity: Severity }) {
  const color =
    severity === "critical"
      ? "text-danger"
      : severity === "warning"
        ? "text-warn"
        : severity === "good"
          ? "text-good"
          : "text-accent";

  if (kind === "degradation" || kind === "latency") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        className={`h-5 w-5 ${color}`}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M3 14.5 7.5 9l3.2 3.2L17 5" />
        <path d="M13.5 5H17v3.5" />
      </svg>
    );
  }
  if (kind === "volume") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        className={`h-5 w-5 ${color}`}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="m10 3 7 4-7 4-7-4 7-4Z" />
        <path d="m3 10 7 4 7-4" />
        <path d="m3 13.5 7 4 7-4" />
      </svg>
    );
  }
  if (kind === "steady") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        className={`h-5 w-5 ${color}`}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="m4 10.5 3.5 3.5L16 5.5" />
      </svg>
    );
  }
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      className={`h-5 w-5 ${color}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M2.5 10h3l2-5 4 10 2.5-6 1.5 2h2" />
    </svg>
  );
}

export default function InsightCard({
  insight,
  focusedService,
  onFocus,
}: InsightCardProps) {
  const meta = severityMeta[insight.severity];
  const isFocused =
    insight.focusService !== null && insight.focusService === focusedService;

  return (
    <article
      className={`card flex flex-1 basis-full flex-col p-4 sm:p-5 md:basis-[320px] ${meta.surface}`}
      style={{ borderLeft: `3px solid ${meta.border}` }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] ${meta.badge}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
            {meta.label}
          </span>
          {insight.service ? (
            <span className="font-mono text-[11px] text-muted">
              {insight.service}
            </span>
          ) : null}
        </div>
        <InsightIcon kind={insight.kind} severity={insight.severity} />
      </div>

      <h3 className="mt-3 text-[15px] font-semibold leading-snug tracking-[-0.01em]">
        {insight.title}
      </h3>
      <p className="mt-1.5 flex-1 text-[13px] leading-relaxed text-muted">
        {insight.detail}
      </p>

      {insight.focusService ? (
        <div className="mt-3">
          {isFocused ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-1 text-[11px] font-medium text-accent">
              Focused
            </span>
          ) : (
            <button
              type="button"
              onClick={() => onFocus(insight.focusService as string)}
              className="inline-flex items-center gap-1 rounded-md text-[11px] font-medium text-accent underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              Focus {insight.focusService}
              <svg
                aria-hidden="true"
                viewBox="0 0 12 12"
                className="h-3 w-3"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M2.5 6h7M6.5 2.8 9.7 6l-3.2 3.2" />
              </svg>
            </button>
          )}
        </div>
      ) : null}
    </article>
  );
}
