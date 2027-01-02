import clsx from "clsx";

export interface RangeOption { label: string; seconds: number; }

/**
 * Picks how far back a chart looks. One look and one set of keys everywhere a time range is chosen,
 * so the node page, the dashboard and the observability page behave the same.
 */
export function RangePicker({ value, options, onChange, label = "Time range", className }: {
  value: number; options: readonly RangeOption[]; onChange: (seconds: number) => void; label?: string; className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={clsx("inline-flex overflow-hidden rounded-md border border-slate-700", className)}>
      {options.map((o) => (
        <button key={o.seconds} type="button" aria-pressed={o.seconds === value} onClick={() => onChange(o.seconds)}
          className={clsx("px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400",
            o.seconds === value ? "bg-cyan-500/20 text-cyan-200" : "text-slate-300 hover:bg-slate-800")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
