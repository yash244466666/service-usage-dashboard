import type { AdjustmentType, QualityReport } from "@/lib/types";

type QualityPanelProps = {
  quality: QualityReport;
};

const adjustmentLabels: Record<AdjustmentType, string> = {
  invalid: "Invalid",
  duplicate: "Duplicate",
  relabeled: "Relabeled",
  conflict: "Conflict",
  gap: "Gap",
  missing_p95: "Missing p95",
  negative_cost: "Credit",
};

function Chevron() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 12 12"
      className="h-3.5 w-3.5 transition-transform duration-200 group-open:rotate-180"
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

export default function QualityPanel({ quality }: QualityPanelProps) {
  const { counts, coverage, adjustments, source } = quality;
  const warningCount = adjustments.filter(
    (adjustment) => adjustment.severity === "warning",
  ).length;
  const coverageText = coverage.complete
    ? "Complete"
    : `${coverage.expectedServiceDays - coverage.serviceDays} missing`;

  return (
    <section
      id="data-quality"
      className="card mt-8 scroll-mt-6 overflow-hidden"
      aria-labelledby="data-quality-heading"
    >
      <details className="group">
        <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3 px-4 py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 sm:px-5">
          <div className="flex items-start gap-3">
            <span
              className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                warningCount > 0 ? "bg-warn" : "bg-good"
              }`}
            />
            <div>
              <h2
                id="data-quality-heading"
                className="text-sm font-semibold tracking-[-0.01em]"
              >
                Data quality
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-muted">
                {counts.raw} source rows → {counts.clean} clean ·{" "}
                {adjustments.length} {adjustments.length === 1 ? "note" : "notes"}{" "}
                · {coverage.serviceDays}/{coverage.expectedServiceDays}{" "}
                service-days covered
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted transition-colors group-hover:text-ink">
            Review the edits
            <Chevron />
          </span>
        </summary>

        <div className="border-t border-line px-4 pb-5 pt-4 sm:px-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-line bg-surface-2 px-3.5 py-3">
              <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                Source rows
              </div>
              <div className="mt-1 text-xl font-semibold tabular-nums">
                {counts.raw}
              </div>
              <div className="mt-0.5 text-[11px] text-muted">
                as delivered
              </div>
            </div>
            <div className="rounded-xl border border-line bg-surface-2 px-3.5 py-3">
              <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                Clean rows
              </div>
              <div className="mt-1 text-xl font-semibold tabular-nums">
                {counts.clean}
              </div>
              <div className="mt-0.5 text-[11px] text-muted">
                after repairs
              </div>
            </div>
            <div className="rounded-xl border border-line bg-surface-2 px-3.5 py-3">
              <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                Coverage
              </div>
              <div className="mt-1 flex items-center gap-1.5 text-xl font-semibold tabular-nums">
                {coverageText}
                {coverage.complete ? (
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 16 16"
                    className="h-4 w-4 text-good"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="m3.5 8.5 3 3 6-7" />
                  </svg>
                ) : null}
              </div>
              <div className="mt-0.5 text-[11px] text-muted">
                {coverage.serviceDays}/{coverage.expectedServiceDays} service-days
              </div>
            </div>
            <div className="rounded-xl border border-line bg-surface-2 px-3.5 py-3">
              <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                Services
              </div>
              <div className="mt-1 text-xl font-semibold tabular-nums">
                {coverage.services}
              </div>
              <div className="mt-0.5 text-[11px] text-muted">
                over {coverage.dates} dates
              </div>
            </div>
          </div>

          <div className="mt-5">
            <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">
              What changed in the source
            </h3>
            <ul className="mt-2 divide-y divide-line">
              {adjustments.map((adjustment, index) => (
                <li
                  key={`${adjustment.type}-${adjustment.date ?? "no-date"}-${index}`}
                  className="flex gap-3 py-2.5"
                >
                  <span
                    className={`mt-0.5 inline-flex h-5 shrink-0 items-center rounded-full px-1.5 text-[9px] font-semibold uppercase tracking-[0.07em] ${
                      adjustment.severity === "warning"
                        ? "bg-warn-soft text-warn"
                        : "bg-surface-2 text-muted"
                    }`}
                  >
                    {adjustmentLabels[adjustment.type]}
                  </span>
                  <p className="text-[12px] leading-relaxed text-muted">
                    {adjustment.message}
                  </p>
                </li>
              ))}
            </ul>
            {adjustments.length === 0 ? (
              <p className="mt-2 text-[12px] text-muted">
                No repairs were needed. The source passed validation as-is.
              </p>
            ) : null}
          </div>

          <div className="mt-5 grid gap-4 border-t border-line pt-4 md:grid-cols-2">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">
                Rules applied
              </h3>
              <p className="mt-2 text-[12px] leading-relaxed text-muted">
                Every row is type-checked first. Exact duplicates are dropped.
                A case-variant service label is reassigned only when exactly
                one recurring service is missing that day, the region matches,
                and the row&apos;s request volume is much closer to the missing
                service&apos;s median than to the label it arrived with.
                Conflicting rows that fail that test are dropped, not guessed.
                Missing p95 values stay as gaps; negative cost stays in the
                spend total as a credit.
              </p>
            </div>
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">
                Source
              </h3>
              <p className="mt-2 text-[12px] leading-relaxed text-muted">
                <a
                  href={source.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-accent underline-offset-4 hover:underline"
                >
                  {source.file}
                </a>
                <br />
                Snapshot ends{" "}
                {source.latestDate
                  ? new Intl.DateTimeFormat("en-GB", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                      timeZone: "UTC",
                    }).format(new Date(`${source.latestDate}T00:00:00Z`))
                  : "unknown"}
                . The API rebuilds every aggregate from this file per request.
              </p>
            </div>
          </div>
        </div>
      </details>
    </section>
  );
}
