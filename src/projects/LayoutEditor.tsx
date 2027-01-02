import { Minus, Plus, RotateCcw } from "lucide-react";
import type { Layout, Project, Tier } from "./catalog";
import { customRoles, layoutProblem, roleLimits, withCount } from "./catalog";
import Architecture from "./Architecture";

/**
 * Lets a person rearrange a project's layout: add or remove copies of each part and watch the diagram change. The
 * result is an ordinary layout, so the same fit checks and the same build run on it as on the ready-made ones.
 */
export default function LayoutEditor({ project, start, tiers, onChange }: { project: Project; start: Layout; tiers: Tier[]; onChange: (t: Tier[]) => void }) {
  const total = tiers.reduce((n, t) => n + t.count, 0);
  const changed = JSON.stringify(tiers) !== JSON.stringify(start.tiers);
  return (
    <div className="space-y-3 rounded-lg border border-dashed border-violet-400/50 bg-violet-500/5 p-3" aria-label="Your own layout">
      <p className="text-sm dark:text-slate-300">Starting from <strong>{start.title}</strong>. Add or remove parts; the diagram and the fit checks below follow.</p>
      <ul className="space-y-1">
        {customRoles(project).map((role) => {
          const count = tiers.find((t) => t.role === role)?.count ?? 0;
          const { min, max } = roleLimits(project, role);
          return (
            <li key={role} className="flex items-center justify-between gap-2 text-sm">
              <span className="capitalize">{role}</span>
              <span className="flex items-center gap-2">
                <button type="button" aria-label={`Fewer ${role}`} disabled={count <= min} onClick={() => onChange(withCount(project, tiers, role, count - 1))}
                  className="rounded border p-1 disabled:opacity-40 dark:border-slate-700"><Minus size={14} aria-hidden /></button>
                <span role="status" aria-label={`${role} count`} className="w-5 text-center tabular-nums">{count}</span>
                <button type="button" aria-label={`More ${role}`} disabled={count >= max} onClick={() => onChange(withCount(project, tiers, role, count + 1))}
                  className="rounded border p-1 disabled:opacity-40 dark:border-slate-700"><Plus size={14} aria-hidden /></button>
              </span>
            </li>
          );
        })}
      </ul>
      {total > 0 ? <Architecture tiers={tiers} /> : <p role="note" className="text-sm dark:text-amber-400">Add at least one part.</p>}
      {layoutProblem(project, tiers) && total > 0 && <p role="note" className="text-sm dark:text-amber-400">{layoutProblem(project, tiers)}</p>}
      {changed && (
        <button type="button" onClick={() => onChange(start.tiers)} className="inline-flex items-center gap-1 text-xs underline dark:text-indigo-400">
          <RotateCcw size={12} aria-hidden />Back to {start.title}
        </button>
      )}
    </div>
  );
}
