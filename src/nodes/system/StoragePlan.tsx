import { useState } from "react";
import type { StoragePlan } from "@/api/hooks";
import { Button } from "@/components/ui";

/** The tick belongs to one plan: another digest starts unticked. */
export function planTicked(saved: { digest: string; ticked: boolean } | null, plan: StoragePlan): boolean {
  return !!saved && saved.digest === plan.digest && saved.ticked;
}

/** Whether Apply may be pressed: the node refuses nothing and the person ticked this plan. */
export function planReady(plan: StoragePlan, ticked: boolean): boolean {
  return plan.refusals.length === 0 && ticked && plan.digest !== "";
}

/**
 * What the node says a change to LVM or RAID would do: the devices with their ids, the steps, the warnings, or why
 * it is refused, and one tick that belongs to this plan. Not offered while the node refuses.
 */
export function StoragePlanView({ plan, tickText, busy, onApply }: { plan: StoragePlan; tickText: string; busy?: boolean; onApply: (ticked: boolean) => void }) {
  const [saved, setSaved] = useState<{ digest: string; ticked: boolean } | null>(null);
  const ticked = planTicked(saved, plan);
  return (
    <div className="mt-3 space-y-2 rounded-lg border border-indigo-500/50 bg-slate-950/60 p-3 text-sm" role="group" aria-label="Review the change">
      <p className="font-medium text-slate-100">{plan.summary || "Change"}</p>
      {/* What can lose data comes first, before the detail */}
      {(plan.warnings ?? []).map((w) => <p key={w} className="text-amber-300">{w}</p>)}
      <p className="text-slate-300">{`${plan.before || ""} → ${plan.after || ""}`}</p>
      {(plan.ids ?? []).length > 0 && <ul className="list-disc pl-5 font-mono text-xs text-slate-300">{plan.ids.map((i) => <li key={i}>{i}</li>)}</ul>}
      {(plan.steps ?? []).length > 0 && <ol className="list-decimal pl-5 text-slate-300">{plan.steps.map((s) => <li key={s}>{s}</li>)}</ol>}
      {(plan.refusals ?? []).length > 0 ? (
        <div className="text-rose-300"><p>This is not changed from here:</p><ul className="list-disc pl-5">{plan.refusals.map((r) => <li key={r}>{r}</li>)}</ul></div>
      ) : (
        <>
          <label className="block text-slate-200">
            <input type="checkbox" aria-label="Confirm this change" checked={ticked} onChange={(e) => setSaved({ digest: plan.digest, ticked: e.target.checked })} />
            {` ${tickText}`}
          </label>
          <Button disabled={busy || !planReady(plan, ticked)} onClick={() => onApply(ticked)}>Apply</Button>
        </>
      )}
    </div>
  );
}
