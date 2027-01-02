import clsx from "clsx";
import { ArrowDownRight, ArrowRight, ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";
import { TONE_TEXT, type Tone } from "./tone";

/**
 * One big number with a label, an optional change arrow and an optional small chart.
 * `change` is a percentage; `goodWhen` says whether going up is good ("up", the default) or bad ("down", as for errors).
 */
export function StatCard({ label, value, hint, change, changeUnit = "%", goodWhen = "up", tone, compact, children }: {
  label: string; value: ReactNode; hint?: string; change?: number; /** What `change` is measured in: "%" (default) or " pts" for a change in a value that is itself a percentage. */ changeUnit?: string; goodWhen?: "up" | "down"; tone?: Tone; /** A smaller number, for a value with a unit such as "2.2 Mbit/s" that would otherwise wrap on a phone. */ compact?: boolean; children?: ReactNode;
}) {
  const trend = change === undefined ? undefined : change === 0 ? "flat" : change > 0 ? "up" : "down";
  const good = trend === "flat" ? undefined : trend === goodWhen;
  const Arrow = trend === "up" ? ArrowUpRight : trend === "down" ? ArrowDownRight : ArrowRight;
  return (
    <div className="min-w-0 rounded-xl border border-slate-700/60 bg-slate-900/70 p-4">
      <div className="text-xs uppercase tracking-wide text-slate-400">{label}</div>
      <div className="mt-1 flex items-baseline gap-2">
        <span className={clsx("font-mono font-semibold", compact ? "text-xl sm:text-2xl" : "text-3xl", tone ? TONE_TEXT[tone] : "aurora-text")}>{value}</span>
        {trend && (
          <span role="img" className={clsx("inline-flex items-center text-xs font-medium", good === undefined ? "text-slate-400" : good ? "text-emerald-300" : "text-rose-300")}
            aria-label={`${trend === "flat" ? "unchanged" : `${trend} ${Math.abs(change!)}${changeUnit === "%" ? " percent" : changeUnit === " pts" ? " points" : changeUnit}`}`}>
            <Arrow size={14} aria-hidden />{change !== 0 && `${Math.abs(change!)}${changeUnit}`}
          </span>
        )}
      </div>
      {hint && <div className="mt-0.5 text-xs text-slate-400">{hint}</div>}
      {children && <div className="mt-2">{children}</div>}
    </div>
  );
}
