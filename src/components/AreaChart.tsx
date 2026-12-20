import { useId } from "react";
import type { MetricPoint } from "@/api/types";

/**
 * A small dark-theme area chart. Pass `max` for a fixed scale (such as 100 for
 * percent); without it the scale follows the data. The colour comes from the
 * surrounding text colour, so set it with a text-* class.
 */
export function AreaChart({ points, label, max, unit = "", className = "h-20 w-full" }: {
  points: MetricPoint[]; label: string; max?: number; unit?: string; className?: string;
}) {
  const gradient = useId();
  if (points.length < 2) return <div className={className} role="img" aria-label={`${label}: collecting data`} />;

  const top = max ?? Math.max(1, ...points.map((p) => p.v)) * 1.15;
  const t0 = points[0].t;
  const span = points[points.length - 1].t - t0 || 1;
  const xy = points.map((p) => [((p.t - t0) / span) * 100, 30 - Math.min(p.v / top, 1) * 28 - 1] as const);
  const line = xy.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ");
  const last = points[points.length - 1].v;

  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className={className} role="img" aria-label={`${label}: latest ${last}${unit}`}>
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.35" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[8, 16, 24].map((y) => <line key={y} x1="0" x2="100" y1={y} y2={y} stroke="currentColor" strokeOpacity="0.08" strokeWidth="0.5" vectorEffect="non-scaling-stroke" />)}
      <polygon points={`0,30 ${line} 100,30`} fill={`url(#${gradient})`} />
      <polyline points={line} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
