import type { Tone } from "./tone";

export interface Slice { label: string; value: number; tone: Tone }
const STROKE: Record<Tone, string> = { ok: "#34d399", warn: "#fbbf24", bad: "#fb7185", info: "#22d3ee", muted: "#64748b" };

/** Part-to-whole ring with a legend. Works best with five slices or fewer; empty slices are left out. */
export function Donut({ slices, label, centre }: { slices: Slice[]; label: string; centre?: string }) {
  const shown = slices.filter((s) => s.value > 0);
  const total = shown.reduce((a, s) => a + s.value, 0);
  const r = 36, c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="flex items-center gap-4">
      <svg viewBox="0 0 100 100" width={96} height={96} role="img" aria-label={`${label}: ${shown.map((s) => `${s.value} ${s.label}`).join(", ") || "nothing yet"}`}>
        <circle cx="50" cy="50" r={r} fill="none" stroke="#2a3050" strokeWidth="12" />
        {shown.map((s) => {
          const len = (s.value / total) * c;
          const el = <circle key={s.label} cx="50" cy="50" r={r} fill="none" stroke={STROKE[s.tone]} strokeWidth="12"
            strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-offset} transform="rotate(-90 50 50)" />;
          offset += len;
          return el;
        })}
        <text x="50" y="55" textAnchor="middle" className="fill-slate-100 font-mono text-[18px] font-semibold">{centre ?? total}</text>
      </svg>
      <ul className="space-y-1 text-sm">
        {shown.map((s) => (
          <li key={s.label} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: STROKE[s.tone] }} aria-hidden />
            <span className="text-slate-300">{s.label}</span><span className="font-mono text-slate-400">{s.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
