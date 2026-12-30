import clsx from "clsx";
import { TONE_BG, type Tone } from "./tone";

/** A small coloured dot with its meaning in words, for dense lists where a full badge is too loud. */
export function StatusDot({ tone, label, pulse }: { tone: Tone; label: string; pulse?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm text-slate-300">
      <span className={clsx("h-2 w-2 rounded-full", TONE_BG[tone], pulse && "animate-pulse")} aria-hidden />{label}
    </span>
  );
}
