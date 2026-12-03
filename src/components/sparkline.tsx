type SparklineProps = {
  values: (number | null)[];
  width?: number;
  height?: number;
  stroke?: string;
  fill?: string;
  label?: string;
  className?: string;
};

type Point = { x: number; y: number };

function buildSegments(
  values: (number | null)[],
  width: number,
  height: number,
  padding: number,
): Point[][] {
  const numbers = values.filter(
    (value): value is number => value !== null && Number.isFinite(value),
  );
  if (numbers.length === 0) return [];

  const min = Math.min(...numbers);
  const max = Math.max(...numbers);
  const span = max - min || 1;
  const usableHeight = height - padding * 2;
  const xAt = (index: number) =>
    values.length === 1 ? width / 2 : (index / (values.length - 1)) * width;
  const yAt = (value: number) =>
    padding + (1 - (value - min) / span) * usableHeight;

  const segments: Point[][] = [];
  let current: Point[] = [];
  values.forEach((value, index) => {
    if (value === null || !Number.isFinite(value)) {
      if (current.length > 0) segments.push(current);
      current = [];
      return;
    }
    current.push({ x: xAt(index), y: yAt(value) });
  });
  if (current.length > 0) segments.push(current);
  return segments;
}

export default function Sparkline({
  values,
  width = 140,
  height = 36,
  stroke = "var(--accent)",
  fill = "var(--accent-wash)",
  label,
  className,
}: SparklineProps) {
  const segments = buildSegments(values, width, height, 2);
  if (segments.length === 0) {
    return <span className="text-xs text-muted">—</span>;
  }

  const linePath = (segment: Point[]) =>
    segment
      .map((point, index) => `${index === 0 ? "M" : "L"}${point.x},${point.y}`)
      .join(" ");

  const areaPath = (segment: Point[]) => {
    if (segment.length < 2) return "";
    const first = segment[0];
    const last = segment[segment.length - 1];
    return `${linePath(segment)} L${last.x},${height} L${first.x},${height} Z`;
  };

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      preserveAspectRatio="none"
      className={className}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {label ? <title>{label}</title> : null}
      {segments.map((segment, index) => {
        const area = areaPath(segment);
        return (
          <g key={`segment-${index}`}>
            {area ? <path d={area} fill={fill} stroke="none" /> : null}
            <path
              d={linePath(segment)}
              fill="none"
              stroke={stroke}
              strokeWidth={1.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </g>
        );
      })}
    </svg>
  );
}
