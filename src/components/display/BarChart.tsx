import { TONE_BG, type Tone } from "./tone";

export interface Bar { label: string; value: number; tone?: Tone; text?: string }

/** Horizontal bars to compare categories. Bars share one scale (the largest value, or `max`). */
export function BarChart({ bars, label, max }: { bars: Bar[]; label: string; max?: number }) {
  const top = max ?? Math.max(1, ...bars.map((b) => b.value));
  return (
    <ul aria-label={label} className="space-y-1.5 text-sm">
      {bars.map((b) => (
        <li key={b.label} className="grid grid-cols-[minmax(4rem,8rem)_1fr_auto] items-center gap-2">
          <span className="truncate text-slate-300" title={b.label}>{b.label}</span>
          <div className="h-2 rounded bg-slate-700/50" role="img" aria-label={`${b.label}: ${b.text ?? b.value}`}>
            <div className={`h-2 rounded ${TONE_BG[b.tone ?? "info"]}`} style={{ width: `${Math.min(100, Math.max(0, (b.value / top) * 100))}%` }} />
          </div>
          <span className="font-mono text-xs text-slate-400">{b.text ?? b.value}</span>
        </li>
      ))}
    </ul>
  );
}
