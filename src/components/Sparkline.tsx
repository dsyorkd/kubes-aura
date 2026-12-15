/** A tiny trend line. Values are plotted left to right; a flat series draws a flat line. */
export function Sparkline({ values, label, className = "h-10 w-full" }: { values: number[]; label: string; className?: string }) {
  if (values.length < 2) return <div className={className} role="img" aria-label={`${label}: collecting data`} />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * 100).toFixed(1)},${(28 - ((v - min) / span) * 26).toFixed(1)}`);
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className={className} role="img" aria-label={`${label}: latest ${values[values.length - 1]}`}>
      <polyline points={pts.join(" ")} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}
