import { nodeStatusLabel } from "@/lib/fleetState";
import clsx from "clsx";
import { Check, Copy, Loader2, WrapText } from "lucide-react";
import { Link, type LinkProps } from "react-router-dom";
import { useState, type ButtonHTMLAttributes, type ReactNode } from "react";

export function Card({ title, action, children, className }: {
  title?: string; action?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    <section className={clsx("animate-rise rounded-xl border border-slate-700/60 bg-slate-900/70 shadow-lg shadow-black/30 backdrop-blur transition-colors hover:border-indigo-400/30", className)}>
      {title && (
        <header className="flex items-center justify-between border-b border-slate-700/60 px-4 py-3">
          <h2 className="text-sm font-semibold tracking-wide text-slate-100">{title}</h2>{action}
        </header>
      )}
      <div className="min-w-0 break-words p-4">{children}</div>
    </section>
  );
}

const TONES: Record<string, string> = {
  ready: "green", active: "green", online: "green",
  provisioning: "blue", discovered: "blue", pending: "blue",
  maintenance: "amber", degraded: "amber", not_ready: "amber",
  failed: "red", error: "red",
};
const COLORS: Record<string, string> = {
  green: "bg-emerald-400/10 text-emerald-300 ring-1 ring-inset ring-emerald-400/30",
  blue: "bg-cyan-400/10 text-cyan-300 ring-1 ring-inset ring-cyan-400/30",
  amber: "bg-amber-400/10 text-amber-300 ring-1 ring-inset ring-amber-400/30",
  red: "bg-rose-400/10 text-rose-300 ring-1 ring-inset ring-rose-400/30",
  gray: "bg-slate-700/40 text-slate-300 ring-1 ring-inset ring-slate-500/30",
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  return (
    <span className={clsx("inline-block rounded-full px-2 py-0.5 text-xs font-medium", COLORS[TONES[status] ?? "gray"])}>
      {label ?? status.replace(/_/g, " ")}
    </span>
  );
}

/** A node's status, in words a newcomer would not read as a fault. */
export function NodeStatusBadge({ status }: { status: string }) {
  return <StatusBadge status={status} label={nodeStatusLabel(status)} />;
}

type Variant = "default" | "outline" | "danger";
const buttonClass = (variant: Variant, className?: string) =>
  clsx(
    "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition disabled:opacity-50",
    variant === "default" && "bg-gradient-to-r from-indigo-500 to-violet-500 text-white shadow-glow-sm hover:from-cyan-500 hover:to-indigo-500 hover:shadow-glow",
    variant === "outline" && "border border-slate-600 text-slate-200 hover:border-cyan-400/60 hover:bg-cyan-400/5",
    variant === "danger" && "bg-rose-600 text-white hover:bg-rose-500",
    className,
  );

export function Button({ variant = "default", className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button {...p} className={buttonClass(variant, className)} />;
}

/** A link that looks like a button; avoids nesting a <button> inside an <a>. */
export function LinkButton({ variant = "default", className, ...p }: LinkProps & { variant?: Variant }) {
  return <Link {...p} className={buttonClass(variant, className)} />;
}

export function Loading() {
  return <div className="flex justify-center p-8 text-slate-500"><Loader2 className="animate-spin" aria-label="Loading" /></div>;
}

export function ErrorState({ error }: { error: unknown }) {
  // A change the person called off is not an error worth showing.
  if (error instanceof Error && error.name === "ChangeDeclined") return null;
  return (
    <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
      {error instanceof Error ? error.message : "Something went wrong"}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="p-6 text-center text-sm text-slate-500">{children}</p>;
}

export function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="aurora-text mt-1 font-mono text-3xl font-semibold">{value}</dd>
    </div>
  );
}

export const fmtBytes = (n: number) => {
  if (!n) return "–";
  const u = ["B", "KB", "MB", "GB", "TB"]; let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(i ? 1 : 0)} ${u[i]}`;
};

export const fmtTime = (s?: string) => (s && !s.startsWith("0001") ? new Date(s).toLocaleString() : "never");

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block text-sm">
      <span className="font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

export const inputClass =
  "mt-1 w-full rounded-lg border border-slate-600 bg-slate-950/80 px-3 py-2 placeholder:text-slate-500";

export interface Column<T> {
  header: string;
  cell: (row: T) => ReactNode;
  /** Monospace text, such as names and addresses. */
  mono?: boolean;
  /** The first column is the card title on a phone; an action column sits at the bottom of the card. */
  action?: boolean;
}

/**
 * A table on wide screens and a stack of cards on a phone, so long names, addresses and
 * messages wrap instead of being cut off or scrolled sideways.
 */
/** True when a click landed on something that does its own thing (a link, a button, a field), so the row must leave it alone. */
export const onOwnControl = (target: Pick<Element, "closest"> | EventTarget | null) =>
  typeof (target as Element | null)?.closest === "function" && (target as Element).closest("a,button,input,select,textarea,summary,label") !== null;

/**
 * Rows of a list as a table, or as cards on a phone. With `onRowClick`, a click anywhere on a table row opens it; the
 * row's own link stays the way for a keyboard or a screen reader to get there, so the click is a convenience only.
 */
export function DataTable<T>({ columns, rows, rowKey, onRowClick }: { columns: Column<T>[]; rows: T[]; rowKey: (row: T) => string; onRowClick?: (row: T) => void }) {
  const [title, ...rest] = columns.filter((c) => !c.action);
  const actions = columns.filter((c) => c.action);
  return (
    <>
      <ul className="divide-y divide-slate-700/60 sm:hidden">
        {rows.map((r) => (
          <li key={rowKey(r)} className="space-y-1.5 py-3 text-sm">
            <div className={clsx("break-all font-medium", title.mono && "font-mono")}>{title.cell(r)}</div>
            <dl className="space-y-1">
              {rest.map((c) => (
                <div key={c.header} className="flex gap-3">
                  <dt className="w-24 shrink-0 text-xs uppercase tracking-wide text-slate-500">{c.header}</dt>
                  <dd className={clsx("min-w-0 flex-1 break-words", c.mono && "font-mono text-xs")}>{c.cell(r)}</dd>
                </div>
              ))}
            </dl>
            {actions.length > 0 && <div className="flex flex-wrap gap-2 pt-1">{actions.map((c) => <span key={c.header || "actions"}>{c.cell(r)}</span>)}</div>}
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase text-slate-500">
            <tr>{columns.map((c, i) => <th key={c.header || i} className="py-2 pr-4 font-medium">{c.header}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={rowKey(r)}
                className={clsx("border-t border-slate-700/60 align-top", onRowClick && "cursor-pointer hover:bg-slate-800/60")}
                onClick={onRowClick ? (e) => { if (!onOwnControl(e.target)) onRowClick(r); } : undefined}
              >
                {columns.map((c, i) => (
                  <td key={c.header || i} className={clsx("py-2 pr-4", c.mono && "break-words font-mono", c.action && "whitespace-nowrap text-right")}>{c.cell(r)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

/**
 * Commands, YAML and logs. Wraps long lines by default so nothing is cut off on a phone;
 * "Wrap" turns that off for wide output, which then scrolls inside the block.
 */
export function CodeBlock({ text, label, copy = true, maxHeight }: { text: string; label: string; copy?: boolean; maxHeight?: boolean }) {
  const [wrap, setWrap] = useState(true);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  async function doCopy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopyFailed(false);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // No clipboard outside HTTPS and localhost, or permission was refused: say so rather than do nothing.
      setCopied(false);
      setCopyFailed(true);
    }
  }
  const btn = "flex items-center gap-1 rounded bg-slate-700 px-2 py-1 text-xs text-slate-100 hover:bg-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400";
  return (
    <div className="min-w-0 overflow-hidden rounded-lg border border-slate-700 bg-slate-950/80">
      <div className="flex justify-end gap-1.5 border-b border-slate-800 px-2 py-1.5">
        <button type="button" onClick={() => setWrap((w) => !w)} aria-pressed={wrap} aria-label={`Wrap lines of ${label}`} className={clsx(btn, wrap && "ring-1 ring-cyan-400/60")}>
          <WrapText size={12} aria-hidden />Wrap
        </button>
        {copy && (
          <button type="button" onClick={doCopy} aria-label={`Copy ${label}`} className={btn}>
            {copied ? <Check size={12} aria-hidden /> : <Copy size={12} aria-hidden />}{copied ? "Copied" : "Copy"}
          </button>
        )}
      </div>
      {copyFailed && <p role="status" className="px-3 pt-2 text-xs text-amber-300">Couldn't copy from here. Select the text and copy it by hand.</p>}
      <pre aria-label={label} tabIndex={0}
        className={clsx("overflow-auto p-3 font-mono text-xs leading-relaxed text-slate-100", maxHeight && "max-h-96",
          wrap ? "whitespace-pre-wrap break-words" : "whitespace-pre")}>{text}</pre>
    </div>
  );
}
