import clsx from "clsx";
import { Loader2 } from "lucide-react";
import { Link, type LinkProps } from "react-router-dom";
import type { ButtonHTMLAttributes, ReactNode } from "react";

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
      <div className="p-4">{children}</div>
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
