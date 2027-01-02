import clsx from "clsx";
import { TONE_BG, TONE_TEXT, levelTone, percentOf, type Tone } from "./tone";

/** A horizontal bar for progress or capacity. Pass `tone` to fix the colour, otherwise it follows how full it is. */
export function ProgressBar({ value, total = 100, label, tone, caption, className }: {
  value: number; total?: number; label: string; tone?: Tone; caption?: string; className?: string;
}) {
  const pct = percentOf(value, total);
  const t = tone ?? levelTone(pct);
  return (
    <div className={clsx("min-w-24", className)}>
      <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-1.5 rounded bg-slate-700/60">
        <div className={clsx("h-1.5 rounded transition-[width]", TONE_BG[t])} style={{ width: `${pct}%` }} />
      </div>
      {caption !== undefined && <div className="mt-0.5 text-xs text-slate-400">{caption}</div>}
    </div>
  );
}

/** The inside of the ring is about 70 units wide, so a long text such as "123.4 MB" is set smaller to stay inside it. */
export function gaugeTextSize(text: string): number {
  return text.length <= 4 ? 18 : Math.max(9, Math.min(18, Math.floor(62 / (text.length * 0.62))));
}

/** A round gauge (three-quarter ring) for one percentage such as CPU or temperature against its limit. */
export function Gauge({ value, max = 100, label, text, tone, size = 96 }: {
  value: number; max?: number; label: string; text?: string; tone?: Tone; size?: number;
}) {
  const pct = percentOf(value, max);
  const t = tone ?? levelTone(pct);
  const r = 40, c = 2 * Math.PI * r, arc = c * 0.75;
  return (
    <div className="inline-flex flex-col items-center" role="img" aria-label={`${label}: ${text ?? `${pct}%`}`}>
      <svg viewBox="0 0 100 100" width={size} height={size} className={TONE_TEXT[t]}>
        <circle cx="50" cy="50" r={r} fill="none" stroke="currentColor" strokeOpacity="0.15" strokeWidth="9" strokeLinecap="round"
          strokeDasharray={`${arc} ${c}`} transform="rotate(135 50 50)" />
        <circle cx="50" cy="50" r={r} fill="none" stroke="currentColor" strokeWidth="9" strokeLinecap="round"
          strokeDasharray={`${(arc * pct) / 100} ${c}`} transform="rotate(135 50 50)" />
        <text x="50" y="54" textAnchor="middle" className="fill-slate-100 font-mono font-semibold" style={{ fontSize: gaugeTextSize(text ?? `${pct}%`) }}>{text ?? `${pct}%`}</text>
      </svg>
      <span className="text-xs text-slate-400">{label}</span>
    </div>
  );
}
