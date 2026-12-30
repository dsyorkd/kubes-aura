/** Shared colour rules for the display components, so the same value looks the same everywhere. */
export type Tone = "ok" | "warn" | "bad" | "info" | "muted";

export const TONE_TEXT: Record<Tone, string> = {
  ok: "text-emerald-300", warn: "text-amber-300", bad: "text-rose-300", info: "text-cyan-300", muted: "text-slate-400",
};
export const TONE_BG: Record<Tone, string> = {
  ok: "bg-emerald-400", warn: "bg-amber-400", bad: "bg-rose-400", info: "bg-cyan-400", muted: "bg-slate-500",
};

/** Colour for a "how full" percentage: calm below `warnAt`, amber up to `badAt`, red above. */
export function levelTone(percent: number, warnAt = 70, badAt = 90): Tone {
  if (percent >= badAt) return "bad";
  if (percent >= warnAt) return "warn";
  return "ok";
}

/** A fraction as a whole percentage clamped to 0..100; an empty total is 0, not NaN. */
export function percentOf(value: number, total: number): number {
  if (!total || !Number.isFinite(value) || !Number.isFinite(total)) return 0;
  return Math.min(100, Math.max(0, Math.round((value / total) * 100)));
}

/** Change from `previous` to `current` as a percentage, or undefined when there is nothing to compare. */
export function changePercent(current: number, previous: number): number | undefined {
  if (!previous || !Number.isFinite(previous) || !Number.isFinite(current)) return undefined;
  return Math.round(((current - previous) / Math.abs(previous)) * 100);
}
