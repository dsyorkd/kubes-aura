import type { Tier } from "./catalog";
import { Box, diagramStyle } from "./Topology";

/**
 * A layered diagram: the first tier is what users reach, each tier below it
 * is what the one above depends on. Tiers with several Pis show each one.
 */
export default function Architecture({ tiers }: { tiers: Tier[] }) {
  const bw = 120, bh = 66, gap = 16, rowGap = 26;
  const widest = Math.max(...tiers.map((t) => t.count), 1);
  const width = widest * bw + (widest - 1) * gap + 24;
  const height = tiers.length * bh + (tiers.length - 1) * rowGap + 16;
  const cx = width / 2;
  const rowStart = (count: number) => (width - (count * bw + (count - 1) * gap)) / 2;
  const total = tiers.reduce((n, t) => n + t.count, 0);
  const line = "stroke-slate-300 dark:stroke-slate-600";

  return (
    <div className="overflow-x-auto"><svg viewBox={`0 0 ${width} ${height}`} style={diagramStyle(width)} role="img" className="mx-auto block"
      aria-label={`${total} ${total === 1 ? "Pi" : "Pis"}: ${tiers.map((t) => `${t.count} ${t.role}`).join(", then ")}`}>
      {tiers.map((t, ti) => {
        const y = 8 + ti * (bh + rowGap);
        const x0 = rowStart(t.count);
        return (
          <g key={ti}>
            {ti > 0 && <line x1={cx} y1={y - rowGap} x2={cx} y2={y} className={line} strokeWidth={2} />}
            {Array.from({ length: t.count }, (_, i) => (
              <Box key={i} x={x0 + i * (bw + gap)} y={y} w={bw} h={bh} role={t.role} slot={{ label: t.count > 1 ? `#${i + 1}` : "1 Pi" }} />
            ))}
          </g>
        );
      })}
    </svg></div>
  );
}
