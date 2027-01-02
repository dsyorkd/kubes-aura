import { useEffect, useRef, useState } from "react";
import { Ban, Check, Timer, Undo2 } from "lucide-react";
import type { NetChange } from "@/api/types";
import { Button, Field, inputClass } from "@/components/ui";
import { useNamespaces } from "@/explorer/hooks";
import { useClusterChangeMutations, useClusterChanges } from "./hooks";

/** The cluster's own namespaces: blocking traffic there could stop the cluster, so the server refuses and the list leaves them out. */
export const PROTECTED_NAMESPACES = ["kube-system", "kube-public", "kube-node-lease"];

export const TIMERS = [
  { seconds: 30, label: "30 seconds" },
  { seconds: 60, label: "1 minute" },
  { seconds: 300, label: "5 minutes" },
  { seconds: 600, label: "10 minutes" },
];

/** Seconds left until a deadline, never below zero. */
export const secondsLeft = (deadline: string | undefined, now: number) => (deadline ? Math.max(0, Math.ceil((Date.parse(deadline) - now) / 1000)) : 0);

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

const WORDS: Record<NetChange["status"], string> = {
  staged: "Waiting for review",
  applying: "Being applied",
  applied: "Applied, not yet kept",
  reverting: "Being undone",
  confirmed: "Kept",
  reverted: "Undone",
  failed: "Could not be applied",
};

/** Namespaces where the last settled change left a block in place, so they can offer "Stop blocking". */
export function blockedNamespaces(changes: NetChange[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const c of changes) { // newest first
    if (seen.has(c.namespace)) continue;
    if (["staged", "applying", "applied", "reverting"].includes(c.status)) { seen.add(c.namespace); continue; }
    if (c.status === "confirmed") {
      seen.add(c.namespace);
      if (c.kind === "policy.add_deny_ingress") out.push(c.namespace);
    }
  }
  return out;
}

function Countdown({ change, onExpired }: { change: NetChange; onExpired: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  const left = secondsLeft(change.confirm_by, now);
  // The parent passes a new callback on every render; keep the latest in a ref so the expired timer below is not restarted by it.
  const latest = useRef(onExpired);
  latest.current = onExpired;
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (left > 0) return;
    latest.current();
    const t = setInterval(() => latest.current(), 10_000); // the controller undoes it on its next look, so keep looking
    return () => clearInterval(t);
  }, [left]);
  return (
    <p className="flex items-center gap-2 text-amber-200" role="timer" aria-live="off">
      <Timer size={14} aria-hidden />
      {left > 0 ? <>It undoes itself in <b className="font-mono">{clock(left)}</b> unless you keep it.</> : "The timer ended. The controller is undoing it."}
    </p>
  );
}

function Review({ change, api, timer, setTimer, reachable }: { change: NetChange; api: ReturnType<typeof useClusterChangeMutations>; timer: number; setTimer: (n: number) => void; reachable: boolean }) {
  const busy = api.apply.isPending || api.discard.isPending;
  return (
    <div className="space-y-2 rounded-lg border border-violet-400/50 border-dashed bg-violet-500/5 p-3" aria-label="Proposed change">
      <p className="font-medium text-slate-100">{change.summary}</p>
      <p className="text-xs text-slate-400">Now: {change.before}</p>
      <p className="text-xs text-violet-200">After: {change.after}</p>
      {(change.warnings ?? []).length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-amber-200">
          {(change.warnings ?? []).map((w) => <li key={w}>{w}</li>)}
        </ul>
      )}
      <Field label="Undo it by itself after">
        <select className={inputClass} value={timer} onChange={(e) => setTimer(Number(e.target.value))}>
          {TIMERS.map((t) => <option key={t.seconds} value={t.seconds}>{t.label}</option>)}
        </select>
      </Field>
      <p className="text-xs text-slate-500">Nothing changes until you apply. Once applied, check that things still work, then keep it. If you do not, it is undone when the timer ends.</p>
      <div className="flex gap-2">
        <Button disabled={busy || !reachable} onClick={() => api.apply.mutate({ id: change.id, rollback_seconds: timer })}>Apply</Button>
        <Button variant="outline" disabled={busy} onClick={() => api.discard.mutate(change.id)}>Discard</Button>
      </div>
    </div>
  );
}

/**
 * Edits to a running cluster's networking: plan, review, apply with a rollback timer, keep or undo. It blocks traffic
 * into a namespace with one policy that Pi Controller owns. A cluster cannot switch its network plugin or its address
 * ranges once it is running, so those are not offered here.
 */
export default function ClusterChanges({ clusterId, reachable }: { clusterId: number; reachable: boolean }) {
  const { data: changes = [], error: listError, refetch } = useClusterChanges(clusterId);
  const { data: namespaces = [], error: namespacesError } = useNamespaces(clusterId);
  const api = useClusterChangeMutations(clusterId);
  const [ns, setNs] = useState("");
  const [timer, setTimer] = useState(60);
  const open = changes.find((c) => ["staged", "applying", "applied", "reverting"].includes(c.status));
  const blocked = blockedNamespaces(changes);
  const choices = namespaces.map((n) => n.name).filter((n) => !PROTECTED_NAMESPACES.includes(n) && !blocked.includes(n));
  const failure = [api.stage, api.apply, api.confirm, api.revert, api.discard].map((m) => m.error).find(Boolean) ?? namespacesError;
  const working = api.confirm.isPending || api.revert.isPending;
  // A selection that is no longer offered (blocked meanwhile, namespace gone) counts as no selection.
  const chosen = choices.includes(ns) ? ns : "";
  const settled = changes.filter((c) => ["confirmed", "reverted", "failed"].includes(c.status)).slice(0, 5);

  return (
    <section className="space-y-3 border-t border-slate-800 pt-3" aria-label="Change this cluster's networking">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-100"><Ban size={14} aria-hidden />Block traffic into a namespace</h3>
      <p className="text-xs text-slate-400">Pods in the namespace stop accepting traffic from outside it, unless another policy allows it. You review what would stop working first.</p>
      {(failure || listError) && <p role="alert" className="text-rose-300">{(failure ?? listError)?.message}</p>}

      {open?.status === "staged" && <Review change={open} api={api} timer={timer} setTimer={setTimer} reachable={reachable} />}
      {(open?.status === "applying" || open?.status === "reverting") && <p role="status" className="text-slate-300">{WORDS[open.status]}: {open.summary}</p>}
      {open?.status === "applied" && (
        <div className="space-y-2 rounded-lg border border-amber-400/50 bg-amber-500/5 p-3" aria-label="Applied change">
          <p className="font-medium text-slate-100">{open.summary}</p>
          <Countdown change={open} onExpired={() => void refetch()} />
          <div className="flex gap-2">
            <Button disabled={working} onClick={() => api.confirm.mutate(open.id)}><Check size={14} aria-hidden />Keep it</Button>
            <Button variant="outline" disabled={working || !reachable} onClick={() => api.revert.mutate(open.id)}><Undo2 size={14} aria-hidden />Undo now</Button>
          </div>
        </div>
      )}

      {!open && (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (chosen) api.stage.mutate({ kind: "policy.add_deny_ingress", namespace: chosen }); }}>
          <Field label="Namespace">
            <select className={inputClass} value={chosen} onChange={(e) => setNs(e.target.value)} disabled={!reachable}>
              <option value="">Choose one</option>
              {choices.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </Field>
          <Button type="submit" disabled={!chosen || api.stage.isPending || !reachable}>Review change</Button>
        </form>
      )}
      {!reachable && <p className="text-xs text-slate-500">The cluster cannot be reached right now, so it cannot be changed.</p>}

      {!open && blocked.length > 0 && (
        <ul className="space-y-1">
          {blocked.map((n) => (
            <li key={n} className="flex items-center justify-between gap-2">
              <span>Blocking traffic into <b className="text-slate-100">{n}</b></span>
              <Button variant="outline" disabled={api.stage.isPending || !reachable} onClick={() => api.stage.mutate({ kind: "policy.remove_deny_ingress", namespace: n })}>Stop blocking</Button>
            </li>
          ))}
        </ul>
      )}

      {settled.length > 0 && (
        <details className="text-xs text-slate-400">
          <summary className="cursor-pointer">Recent changes</summary>
          <ul className="mt-1 space-y-1">
            {settled.map((c) => (
              <li key={c.id}>
                {c.summary} · <span className="text-slate-200">{WORDS[c.status]}</span>
                {c.reverted_because === "timer" ? " (the timer ended)" : ""}
                {c.error ? <span className="text-rose-300"> · {c.error}</span> : null}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
