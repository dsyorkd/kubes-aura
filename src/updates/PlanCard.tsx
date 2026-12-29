import { useState } from "react";
import { Button, Card, Field, inputClass } from "@/components/ui";
import { canStart, confirmationsNeeded, invalidatesPlan, requestOf, stepSummary, stepsOf, type UpdateForm } from "./logic";
import { usePlanUpdate, useRolloutMutations } from "./hooks";

const blank = (cluster: string): UpdateForm => ({
  cluster, scope: "security", targetK3s: "", allowLowQuorum: false, autoRollbackFailing: false, autoReboot: true, allowMinorK3s: false, api: false, netboot: {}, migrations: {}, noRollback: {},
});

function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex items-start gap-2 text-sm text-slate-200">
      <input type="checkbox" className="mt-1" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

/** Make a plan from what the nodes say right now, read it, say yes to what it asks, and start it. */
export function PlanCard({ clusters, canChange }: { clusters: string[]; canChange: boolean }) {
  const [form, setForm] = useState<UpdateForm>(() => blank(clusters[0] ?? ""));
  const plan = usePlanUpdate();
  const { start } = useRolloutMutations();
  // The plan on screen was made from these choices. Changing any of them makes it out of date, so it goes.
  const set = (patch: Partial<UpdateForm>) => {
    if (invalidatesPlan(patch)) { plan.reset(); start.reset(); }
    setForm((f) => ({ ...f, ...patch }));
  };
  const view = plan.data;
  const need = view ? confirmationsNeeded(view, form.scope) : null;
  const blocked = view ? canStart(view, form) : null;
  const factOf = new Map((view?.facts ?? []).map((f) => [f.name, f]));
  const warnings = [...new Set([...(view?.warnings ?? []), ...(view?.plan.warnings ?? [])])];

  return (
    <Card title="Plan an update">
      <p className="max-w-2xl text-sm text-slate-400">
        One planned rollout, node by node. Each node's old package versions are saved first, so a step can be rolled back wherever the
        packages allow it; the plan marks every step that cannot. The first thing it does is read every node, so what you see is what the
        nodes say now. Nothing changes until you press Start.
      </p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label="Cluster">
          <select className={inputClass} value={form.cluster} onChange={(e) => set({ cluster: e.target.value })}>
            {clusters.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </Field>
        <Field label="Which updates" hint={form.scope === "security" ? "Only packages the nodes report as security updates. Updates a node cannot class are left out, and the plan says so." : "Every waiting package update, including ones a node cannot class."}>
          <select className={inputClass} value={form.scope} onChange={(e) => set({ scope: e.target.value as "security" | "all" })}>
            <option value="security">Security updates only</option>
            <option value="all">All updates</option>
          </select>
        </Field>
        <Field label="K3s version (optional)" hint="Leave empty to leave K3s alone. Servers go first, one at a time.">
          <input className={inputClass} value={form.targetK3s} onChange={(e) => set({ targetK3s: e.target.value })} placeholder="v1.34.13+k3s1" />
        </Field>
        <div className="space-y-2 self-end">
          <Check checked={form.autoRollbackFailing} onChange={(v) => set({ autoRollbackFailing: v })}>Roll a node back by itself if it does not come back healthy</Check>
          <Check checked={form.autoReboot} onChange={(v) => set({ autoReboot: v })}>Restart a node when its updates need it (it is drained first, and checked before the next one)</Check>
          <Check checked={form.allowMinorK3s} onChange={(v) => set({ allowMinorK3s: v })}>Allow a K3s minor-version upgrade (Kubernetes cannot go back a minor version one node at a time; afterwards the whole cluster can be put back from the snapshot saved before the update, and everything changed in the cluster since is lost)</Check>
          <Check checked={form.allowLowQuorum} onChange={(v) => set({ allowLowQuorum: v })}>Allow a cluster with fewer than three servers (it may lose its API while a server updates)</Check>
        </div>
      </div>
      <div className="mt-4">
        <Button onClick={() => { start.reset(); plan.mutate(requestOf(form)); }} disabled={!form.cluster || plan.isPending}>{plan.isPending ? "Reading the nodes…" : "Show the plan"}</Button>
      </div>
      {plan.error && <p role="alert" className="mt-2 text-sm text-rose-300">{(plan.error as Error).message}</p>}

      {view && need && (
        <div className="mt-5 space-y-4" aria-label="The plan">
          {warnings.length > 0 && (
            <ul className="space-y-1">
              {warnings.map((w) => <li key={w} className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-xs text-amber-200">{w}</li>)}
            </ul>
          )}
          <ol className="space-y-1 text-sm">
            {stepsOf(view).map((s, i) => (
              <li key={s.node} className="flex flex-wrap gap-x-3 rounded-lg bg-slate-800/40 px-3 py-2">
                <span className="text-slate-500">{i + 1}.</span>
                <span className="font-medium text-slate-100">{s.node}</span>
                <span className="text-slate-300">{stepSummary(s, factOf.get(s.node))}</span>
                {s.package_names && s.package_names.length > 0 && (
                  <details className="w-full text-xs text-slate-400">
                    <summary className="cursor-pointer select-none text-slate-500">Show the {s.package_names.length} package{s.package_names.length === 1 ? "" : "s"}</summary>
                    <p className="mt-1 break-words font-mono">{s.package_names.join(", ")}</p>
                  </details>
                )}
                {s.no_rollback && s.no_rollback.length > 0 && <span className="w-full text-xs text-amber-300">Cannot be undone: {s.no_rollback.join("; ")}</span>}
              </li>
            ))}
            {stepsOf(view).length === 0 && <li className="text-slate-400">Nothing to update right now.</li>}
          </ol>
          {(view.plan.refusals ?? []).length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-slate-200">Left alone</h3>
              <ul className="mt-1 space-y-1 text-sm text-slate-400">
                {(view.plan.refusals ?? []).map((r) => (
                  <li key={r.node}>
                    <span className="text-slate-200">{r.node}</span>: {r.reason}
                    {need.noRollback.includes(r.node) && canChange && (
                      <Check checked={!!form.noRollback[r.node]} onChange={(v) => set({ noRollback: { ...form.noRollback, [r.node]: v } })}>
                        Update {r.node} anyway, with no way to roll it back (show the plan again to include it)
                      </Check>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {canChange && (need.api || need.netboot.length > 0 || need.migrations.length > 0) && (
            <div className="space-y-2 rounded-lg border border-slate-600 p-3">
              <h3 className="text-sm font-semibold text-slate-200">Before it can start</h3>
              {need.api && <Check checked={form.api} onChange={(v) => set({ api: v })}>One node serves this page. It is updated last, and this page disconnects while it restarts.</Check>}
              {need.netboot.map((n) => (
                <Check key={n} checked={!!form.netboot[n]} onChange={(v) => set({ netboot: { ...form.netboot, [n]: v } })}>
                  {n} boots from the network and may not come back from a restart without someone at the machine.
                </Check>
              ))}
              {need.migrations.map((m) => (
                <Check key={m.node} checked={!!form.migrations[m.node]} onChange={(v) => set({ migrations: { ...form.migrations, [m.node]: v } })}>
                  {m.node}: {m.packages.join(", ")} migrates data, which cannot be rolled back with the package.
                </Check>
              ))}
            </div>
          )}
          {canChange ? (
            <div>
              <Button onClick={() => start.mutate(requestOf(form))} disabled={!!blocked || start.isPending}>{start.isPending ? "Starting…" : "Start the rolling update"}</Button>
              {blocked && <p className="mt-2 text-xs text-slate-400">{blocked}</p>}
              <p className="mt-2 text-xs text-slate-500">The controller reads the nodes again when you press Start and plans again; what you see here is a preview.</p>
            </div>
          ) : (
            <p className="text-xs text-slate-500">Starting an update needs an admin.</p>
          )}
          {start.error && <p role="alert" className="text-sm text-rose-300">{(start.error as Error).message}</p>}
        </div>
      )}
    </Card>
  );
}
