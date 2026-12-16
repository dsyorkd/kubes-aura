import clsx from "clsx";
import { Loader2 } from "lucide-react";
import { Link, type LinkProps } from "react-router-dom";
import type { ButtonHTMLAttributes, ReactNode } from "react";

export function Card({ title, action, children, className }: {
  title?: string; action?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    <section className={clsx("rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900", className)}>
      {title && (
        <header className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <h2 className="text-sm font-semibold">{title}</h2>{action}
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
  green: "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300",
  blue: "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300",
  amber: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  red: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  gray: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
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
    "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium disabled:opacity-50",
    variant === "default" && "bg-indigo-600 text-white hover:bg-indigo-500",
    variant === "outline" && "border border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800",
    variant === "danger" && "bg-red-600 text-white hover:bg-red-500",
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
    <div role="alert" className="rounded-md border border-red-300 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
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
      <dd className="mt-1 text-2xl font-semibold">{value}</dd>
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
  "mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950";
