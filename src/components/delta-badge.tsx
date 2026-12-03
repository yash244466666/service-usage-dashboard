import { formatSignedPercent, formatSignedPp } from "@/lib/format";

type DeltaBadgeProps = {
  value: number | null;
  kind: "pct" | "pp";
  variant?: "chip" | "text";
  title?: string;
};

function Arrow({ direction }: { direction: "up" | "down" | "flat" }) {
  if (direction === "flat") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 12 12"
        className="h-3 w-3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      >
        <path d="M2.5 6h7" />
      </svg>
    );
  }
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 12 12"
      className={`h-3 w-3 ${direction === "down" ? "rotate-180" : ""}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 9.5V3" />
      <path d="M3 6 6 3l3 3" />
    </svg>
  );
}

export default function DeltaBadge({
  value,
  kind,
  variant = "chip",
  title = "Compared with the preceding period of equal length",
}: DeltaBadgeProps) {
  if (value === null || !Number.isFinite(value)) {
    return (
      <span
        className={
          variant === "chip"
            ? "inline-flex items-center rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-muted"
            : "text-[11px] text-muted"
        }
      >
        —
      </span>
    );
  }

  const direction = value > 0.00001 ? "up" : value < -0.00001 ? "down" : "flat";
  const tone =
    direction === "up"
      ? "text-danger"
      : direction === "down"
        ? "text-good"
        : "text-muted";
  const chipTone =
    direction === "up"
      ? "bg-danger-soft text-danger"
      : direction === "down"
        ? "bg-good-soft text-good"
        : "bg-surface-2 text-muted";

  const label =
    kind === "pp" ? formatSignedPp(value, 2) : formatSignedPercent(value, 1);

  if (variant === "text") {
    return (
      <span
        title={title}
        className={`inline-flex items-center gap-0.5 text-[11px] font-medium tabular-nums ${tone}`}
      >
        <Arrow direction={direction} />
        {label}
      </span>
    );
  }

  return (
    <span
      title={title}
      className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums ${chipTone}`}
    >
      <Arrow direction={direction} />
      {label}
    </span>
  );
}
