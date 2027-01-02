import { useState } from "react";
import { ApiError } from "@/api/client";
import { Button, Card, StatusBadge } from "@/components/ui";
import { ProgressBar, type Tone } from "@/components/display";
import { ClusterRollbackCard } from "./ClusterRollbackCard";
import { nodeFraction, canRelease, canRollback, clusterRollbackHolds, nodeLine, nodeState, overallTone, rolloutActions, rolloutProgress, stepSummary, type NodeState, type RolloutAction } from "./logic";
import { useRolloutMutations } from "./hooks";
import type { NodeProgress, Rollout } from "./types";

const STATUS_WORDS: Record<string, string> = {
  ready: "Saved, not started", running: "Running", paused: "Paused", done: "Finished", aborted: "Stopped",
};
const STATUS_TONE: Record<string, string> = { running: "provisioning", paused: "maintenance", done: "ready", aborted: "failed", ready: "pending" };
const ACTION_WORDS: Record<RolloutAction, string> = { pause: "Pause after this node", resume: "Resume", skip: "Skip this node", abort: "Stop the update" };
const TONE_CLASS = { green: "text-emerald-300", blue: "text-cyan-300", amber: "text-amber-300", red: "text-rose-300", gray: "text-slate-400" };

const nodeFractionPct = (ns: NodeProgress, state: NodeState) => nodeFraction(ns, state) * 100;
const STATE_TONE: Record<NodeState, Tone> = { done: "ok", updating: "info", failed: "bad", waiting: "muted", skipped: "muted", rolledBack: "muted", rollingBack: "warn" };
const COUNT_WORDS: [NodeState, string, boolean][] = [["done", "done", true], ["updating", "updating", true], ["failed", "failed", true], ["waiting", "waiting", true], ["rollingBack", "rolling back", false], ["rolledBack", "rolled back", false], ["skipped", "skipped", false]];

type Pending = { kind: "abort" } | { kind: "skip" } | { kind: "rollback"; node: string; irreversible?: string } | { kind: "release"; node: string };

/** The update that is going, or the last one: where each node is, and the controls that apply. */
export function RolloutCard({ r, canChange }: { r: Rollout; canChange: boolean }) {
  const m = useRolloutMutations();
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const nodes = r.nodes ?? [];
  const progress = rolloutProgress(r);
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : "That did not work");

  const run = (p: Pending, confirm = false) => {
    setError(null);
    const done = () => setPending(null);
    if (p.kind === "abort") m.act.mutate({ id: r.id, action: "abort" }, { onSuccess: done, onError: fail });
    else if (p.kind === "skip") m.act.mutate({ id: r.id, action: "skip" }, { onSuccess: done, onError: fail });
    else if (p.kind === "release") m.release.mutate({ id: r.id, node: p.node }, { onSuccess: done, onError: fail });
    else m.rollback.mutate({ id: r.id, node: p.node, confirm }, {
      onSuccess: done,
      onError: (e) => {
        if (e instanceof ApiError && e.code === "needs_confirm") setPending({ ...p, irreversible: e.message });
        else fail(e);
      },
    });
  };
  const simple = (a: RolloutAction) => {
    if (a === "abort" || a === "skip") { setError(null); setPending({ kind: a }); return; }
    setError(null);
    m.act.mutate({ id: r.id, action: a }, { onError: fail });
  };

  return (
    <Card title={`Update of ${r.cluster}`} action={<StatusBadge status={STATUS_TONE[r.status] ?? "pending"} label={STATUS_WORDS[r.status] ?? r.status} />}>
      {r.settings?.scope && (
        <p className="text-xs text-slate-400">
          {r.settings.scope === "all" ? "All package updates" : "Security updates only"}
          {r.settings.target_k3s ? `, K3s to ${r.settings.target_k3s}` : ""}.
        </p>
      )}
      {r.message && <p role="status" className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">{r.message}</p>}
      {progress.total > 0 && (
        <div className="mt-3" aria-label="How far the update has got">
          <ProgressBar value={progress.fraction * 100} label="The whole update" tone={overallTone(r, progress)}
            caption={`${progress.counts.done} of ${progress.total} nodes finished${r.status === "aborted" ? ", update stopped" : ""}`} />
          <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-label="Nodes by state">
            {COUNT_WORDS.filter(([k, , always]) => always || progress.counts[k] > 0).map(([k, word]) => (
              <li key={k} className={progress.counts[k] > 0 && k === "failed" ? "text-rose-300" : "text-slate-400"}>{progress.counts[k]} {word}</li>
            ))}
          </ul>
        </div>
      )}
      <ul className="mt-3 divide-y divide-slate-700/50">
        {nodes.map((ns, i) => {
          const line = nodeLine(ns, i, r);
          return (
            <li key={ns.step.node} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm">
              <span className="w-28 font-medium text-slate-100">{ns.step.node}</span>
              <span className="text-xs text-slate-500">{stepSummary(ns.step)}</span>
              <ProgressBar className="w-full sm:w-24" value={nodeFractionPct(ns, nodeState(ns, i, r))} label={`${ns.step.node} progress`} tone={STATE_TONE[nodeState(ns, i, r)]} />
              <span className={`w-full break-words sm:w-auto sm:min-w-[10rem] sm:flex-1 ${TONE_CLASS[line.tone]}`}>{line.label}</span>
              {canChange && !clusterRollbackHolds(r) && canRollback(ns, r.status) && (
                <Button variant="outline" onClick={() => setPending({ kind: "rollback", node: ns.step.node })}>Roll back</Button>
              )}
              {canChange && canRelease(ns, r.status) && (
                <Button variant="outline" onClick={() => setPending({ kind: "release", node: ns.step.node })}>Keep as it is</Button>
              )}
            </li>
          );
        })}
      </ul>
      {r.status === "done" && nodes.some((n) => canRollback(n, r.status)) && (
        <p className="mt-2 text-xs text-slate-500">The restore points of the updated nodes are kept until the node is updated again or you choose Keep as it is.</p>
      )}
      {canChange && <ClusterRollbackCard r={r} />}
      {canChange && rolloutActions(r.status).length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {rolloutActions(r.status).map((a) => (
            <Button key={a} variant={a === "abort" ? "danger" : a === "resume" ? "default" : "outline"} onClick={() => simple(a)} disabled={m.act.isPending}>
              {ACTION_WORDS[a]}
            </Button>
          ))}
        </div>
      )}
      {r.status === "running" && <p className="mt-2 text-xs text-slate-500">Pausing lets the node being updated finish and come back healthy first; nothing is interrupted half way.</p>}
      {pending && canChange && <ConfirmBox pending={pending} onYes={(confirm) => run(pending, confirm)} onNo={() => setPending(null)} busy={m.act.isPending || m.rollback.isPending || m.release.isPending} />}
      {error && <p role="alert" className="mt-2 text-sm text-rose-300">{error}</p>}
    </Card>
  );
}

function ConfirmBox({ pending, onYes, onNo, busy }: { pending: Pending; onYes: (confirm: boolean) => void; onNo: () => void; busy: boolean }) {
  let text = "";
  let yes = "Yes";
  let confirm = false;
  switch (pending.kind) {
    case "abort":
      text = "Stop the update? The node being updated is put back in service. Nodes that were already updated stay updated, and can still be rolled back.";
      yes = "Stop the update";
      break;
    case "skip":
      text = "Leave this node as it is and go on with the next one? It stays in the state it is in now.";
      yes = "Skip it";
      break;
    case "release":
      text = `Keep ${pending.node} as it is? Its saved restore point is let go, so it can no longer be rolled back from this page.`;
      yes = "Keep it, let go of the restore point";
      break;
    case "rollback":
      if (pending.irreversible) {
        text = `${pending.irreversible} Rolling back will not undo those parts.`;
        yes = "Roll back anyway";
        confirm = true;
      } else {
        text = `Roll ${pending.node} back to the versions saved before the update? It restarts if the packages need it.`;
        yes = "Roll back";
      }
      break;
  }
  return (
    <div role="alertdialog" aria-label="Please confirm" className="mt-3 rounded-lg border border-slate-600 bg-slate-950/60 p-3">
      <p className="text-sm text-slate-200">{text}</p>
      <div className="mt-2 flex gap-2">
        <Button variant={pending.kind === "abort" ? "danger" : "default"} onClick={() => onYes(confirm)} disabled={busy}>{yes}</Button>
        <Button variant="outline" onClick={onNo}>Cancel</Button>
      </div>
    </div>
  );
}
