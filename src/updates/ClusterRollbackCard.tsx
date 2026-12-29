import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui";
import { ageWords, canRollBackCluster, focusConfirmation, rollbackConfirmed } from "./logic";
import { useClusterRollback } from "./hooks";
import type { ClusterRollbackPlan, Rollout } from "./types";

const inputClass = "w-full rounded-lg border border-slate-600 bg-slate-950/60 px-3 py-2 text-sm text-slate-100";

/**
 * What a person reads, and types a cluster's name under, before the whole cluster is put back. Shown from the controller's
 * plan as it is: the time of the snapshot, what is lost, and that the cluster's API is down meanwhile.
 */
export function RollbackConfirm({ plan, busy, onYes, onNo }: { plan: ClusterRollbackPlan; busy: boolean; onYes: () => void; onNo: () => void }) {
  const [typed, setTyped] = useState("");
  // Keyboard focus goes to the confirmation when it opens, so it can be answered without finding it first.
  const nameField = useRef<HTMLInputElement>(null);
  useEffect(() => focusConfirmation(nameField.current), []);
  return (
    <div role="alertdialog" aria-label="Put the whole cluster back" className="mt-3 space-y-3 rounded-lg border border-rose-500/40 bg-slate-950/60 p-3">
      <p className="text-sm text-slate-100">
        {plan.resuming ? "Finish putting " : "Put "}<strong>{plan.cluster}</strong> back to K3s {plan.version || "as it was"}, from the snapshot taken at{" "}
        <strong>{plan.snapshot_time}</strong> ({ageWords(plan.age_seconds)} ago). {plan.restore} restores it.
      </p>
      <ul className="list-disc space-y-1 pl-5 text-sm text-amber-200">
        {plan.warnings.map((w) => <li key={w}>{w}</li>)}
      </ul>
      <label className="block text-sm text-slate-200">
        Type the cluster's name, <code>{plan.type_to_confirm}</code>, to confirm
        <input ref={nameField} className={`${inputClass} mt-1`} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} />
      </label>
      <div className="flex gap-2">
        <Button variant="danger" onClick={onYes} disabled={busy || !rollbackConfirmed(typed, plan)}>
          {plan.resuming ? "Finish the rollback" : "Put the cluster back"}
        </Button>
        <Button variant="outline" onClick={onNo}>Not now</Button>
      </div>
    </div>
  );
}

/** Putting a whole cluster back to the K3s it ran before an update: the offer, its progress, and what to do when it stops. */
export function ClusterRollbackCard({ r }: { r: Rollout }) {
  const m = useClusterRollback();
  const [plan, setPlan] = useState<ClusterRollbackPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : "That did not work");
  const mb = r.minor_back;

  const ask = () => {
    setError(null);
    m.plan.mutate(r.id, { onSuccess: setPlan, onError: fail });
  };
  const start = () => {
    if (!plan) return;
    setError(null);
    m.start.mutate({ id: r.id, cluster: plan.cluster, snapshotUnix: plan.snapshot_unix }, { onSuccess: () => setPlan(null), onError: fail });
  };
  const cancel = () => {
    setError(null);
    m.cancel.mutate(r.id, { onError: fail });
  };

  let body: JSX.Element | null = null;
  if (mb?.phase === "running") {
    body = <p role="status" className="text-sm text-cyan-300">Putting the cluster back. Its API is down while the nodes restore and restart. Nothing carries on by itself if this stops.</p>;
  } else if (mb?.phase === "failed") {
    body = (
      <div className="space-y-2">
        <p role="alert" className="text-sm text-rose-300">The rollback stopped and is waiting for you: {mb.err || "a step failed"}.</p>
        {mb.moved
          ? <p className="text-sm text-slate-300">Data has already been moved, so it cannot be cancelled. Fix what the message says, then finish it. Each node still has the data it had before.</p>
          : <p className="text-sm text-slate-300">No data has been moved yet. You can start the nodes that were stopped again, or try the rollback again.</p>}
        <div className="flex flex-wrap gap-2">
          {!mb.moved && <Button variant="outline" onClick={cancel} disabled={m.cancel.isPending}>Cancel: start the stopped nodes again</Button>}
          <Button variant="danger" onClick={ask} disabled={m.plan.isPending}>{mb.moved ? "Finish the rollback…" : "Try again…"}</Button>
        </div>
      </div>
    );
  } else if (mb?.phase === "done") {
    body = <p className="text-sm text-emerald-300">The cluster was put back to how it was at {new Date(mb.snapshot_unix * 1000).toISOString()}.</p>;
  } else if (canRollBackCluster(r)) {
    body = (
      <div className="space-y-2">
        {mb?.phase === "cancelled" && <p className="text-sm text-slate-300">The last rollback was cancelled: every node runs the K3s it ran before.</p>}
        <p className="text-sm text-slate-300">
          A K3s minor version cannot be undone one node at a time: the cluster's own database goes back with it. This puts every node back to the
          K3s it ran before this update, from the snapshot saved before the first node changed. Whatever changed in the cluster since is lost.
        </p>
        <Button variant="outline" onClick={ask} disabled={m.plan.isPending}>Put the whole cluster back…</Button>
      </div>
    );
  }
  if (!body) return null;
  return (
    <div className="mt-4 border-t border-slate-700/50 pt-3">
      <h3 className="text-sm font-semibold text-slate-100">Put the whole cluster back</h3>
      <div className="mt-2">{body}</div>
      {plan && <RollbackConfirm plan={plan} busy={m.start.isPending} onYes={start} onNo={() => setPlan(null)} />}
      {error && <p role="alert" className="mt-2 text-sm text-rose-300">{error}</p>}
    </div>
  );
}
