import type { NodeProgress, Rollout, UpdateFacts, UpdatePlanView, UpdateRequest, UpdateStep } from "./types";

/** The phases of one node, in the order the controller goes through them (index = phase number). */
export const PHASES = [
  "Waiting", "Checked", "Restore point saved", "Upgrade mode on", "Drained", "Packages upgraded", "K3s upgraded",
  "Restarted", "Back and Ready", "Uncordoned", "Verified", "Done",
];

const PHASE_DONE = 11;

export type Tone = "green" | "blue" | "amber" | "red" | "gray";

/** One line saying where a node is, in words and a tone for its badge. */
/** The controller names what it is doing in short words; "soak" is the wait after the node is back, to see that it stays healthy. */
const doing = (what: string) => (what === "soak" ? "watching that it stays healthy" : what);

export function nodeLine(ns: NodeProgress, index: number, r: Pick<Rollout, "status" | "cursor">): { label: string; tone: Tone } {
  if (ns.rollback_active) return { label: "Rolling back", tone: "blue" };
  if (ns.rolled_back) return { label: "Rolled back", tone: "gray" };
  if (ns.rollback_err) return { label: "Rollback stopped: " + ns.rollback_err, tone: "red" };
  if (ns.released) return { label: "Let go (not rolled back)", tone: "gray" };
  if (ns.skipped) return { label: "Skipped", tone: "gray" };
  if (ns.phase >= PHASE_DONE) return { label: "Done", tone: "green" };
  if (ns.err) return { label: "Stopped: " + ns.err, tone: "red" };
  if (index === r.cursor && r.status === "running") return { label: "Updating: " + doing(ns.in_flight || PHASES[Math.min(ns.phase + 1, PHASE_DONE)]), tone: "blue" };
  if (index === r.cursor && r.status === "paused") return { label: "Next, after you resume", tone: "amber" };
  if (r.status === "aborted") return { label: "Not started", tone: "gray" };
  return { label: "Waiting", tone: "gray" };
}

/**
 * A changed node that was not rolled back or let go can be rolled back from its restore point while the update is paused,
 * stopped or finished. The controller refuses it only while the update is running. A finished update keeps the restore
 * points until the same node is updated again or a person lets them go.
 */
export const canRollback = (ns: NodeProgress, status: string) =>
  (status === "paused" || status === "aborted" || status === "done") && !!ns.changed && !ns.rolled_back && !ns.released && !ns.rollback_active;

/** After the rollout ended, a changed node keeps its restore point until it is rolled back or let go. */
export const canRelease = (ns: NodeProgress, status: string) =>
  (status === "done" || status === "aborted") && !!ns.changed && !ns.rolled_back && !ns.released && !ns.rollback_active;

export type RolloutAction = "pause" | "resume" | "skip" | "abort";

/** What can be done to the whole rollout in its state. */
export function rolloutActions(status: string): RolloutAction[] {
  switch (status) {
    case "running": return ["pause", "abort"];
    case "paused": return ["resume", "skip", "abort"];
    case "ready": return ["resume", "abort"];
    default: return [];
  }
}

export const isActive = (r: Rollout) => r.status === "running" || r.status === "paused" || r.status === "ready";

/** The rollout to show: one still going, else the newest. */
export function pickRollout(list: Rollout[] | undefined | null): Rollout | undefined {
  if (!list || list.length === 0) return undefined;
  return list.find(isActive) ?? list[0];
}

/**
 * Every rollout the page must show: the current one, and any other that still holds a node (changed, not rolled back, not
 * let go). The controller keeps such a node locked until a person rolls it back or lets it go, so it must stay reachable.
 */
export function rolloutsToShow(list: Rollout[] | undefined | null): Rollout[] {
  const current = pickRollout(list);
  if (!current || !list) return [];
  const holds = (r: Rollout) => (r.nodes ?? []).some((n) => canRollback(n, r.status) || canRelease(n, r.status));
  return list.filter((r) => r.id === current.id || (r.status !== "ready" && holds(r)));
}

export const stepsOf = (v: UpdatePlanView): UpdateStep[] => (v.plan.batches ?? []).flatMap((b) => b.steps ?? []);

/** What a step does, in a short phrase. */
export function stepSummary(s: UpdateStep, f?: Pick<UpdateFacts, "security_updates" | "other_updates" | "unknown_updates">): string {
  const parts: string[] = [];
  if (s.packages) {
    const n = s.package_names?.length ?? 0;
    const all = f ? f.security_updates + f.other_updates + f.unknown_updates : 0;
    if (n > 0) parts.push(`upgrade ${n} security package${n === 1 ? "" : "s"}`);
    else parts.push(all > 0 ? `upgrade all ${all} waiting package${all === 1 ? "" : "s"}` : "upgrade packages");
  }
  if (s.k3s) parts.push("upgrade K3s");
  if (s.reboot) parts.push("restart");
  return parts.join(", ") || "nothing";
}

export interface Confirmations {
  api: boolean;
  netboot: string[];
  migrations: { node: string; packages: string[] }[];
  noRollback: string[];
}

/** What a person still has to say yes to before this plan can start, taken from the plan and its facts. */
export function confirmationsNeeded(v: UpdatePlanView, scope: "security" | "all"): Confirmations {
  const facts = new Map<string, UpdateFacts>((v.facts ?? []).map((f) => [f.name, f]));
  const steps = stepsOf(v);
  const out: Confirmations = { api: false, netboot: [], migrations: [], noRollback: [] };
  for (const s of steps) {
    const f = facts.get(s.node);
    if ((s.needs_ask ?? []).some((a) => a.includes("serves the UI"))) out.api = true;
    if ((s.packages || s.reboot) && f?.netboot) out.netboot.push(s.node);
    const mig = (scope === "all" ? f?.data_migrating : f?.security_data_migrating) ?? [];
    if (s.packages && mig.length > 0) out.migrations.push({ node: s.node, packages: mig });
  }
  for (const r of v.plan.refusals ?? []) if (r.reason.includes("restore point")) out.noRollback.push(r.node);
  return out;
}

/** Asks in the plan that nothing on this page answers: the plan cannot start until they are gone. */
export function unansweredAsks(v: UpdatePlanView, autoReboot = false): string[] {
  const out: string[] = [];
  for (const s of stepsOf(v)) {
    for (const a of s.needs_ask ?? []) {
      if (a.includes("serves the UI") || a.includes("migrate data")) continue; // each has its own box
      if (a === "reboot" && autoReboot) continue; // the restart box is ticked; the controller plans again on Start
      out.push(`${s.node}: ${a === "reboot" ? "restarts it, and restarts are not allowed yet (tick the restart box and show the plan again)" : a}`);
    }
  }
  return out;
}

export interface UpdateForm {
  cluster: string;
  scope: "security" | "all";
  targetK3s: string;
  allowLowQuorum: boolean;
  autoRollbackFailing: boolean;
  autoReboot: boolean;
  allowMinorK3s: boolean;
  api: boolean;
  netboot: Record<string, boolean>;
  migrations: Record<string, boolean>;
  noRollback: Record<string, boolean>;
}

const onlyTrue = (m: Record<string, boolean>) => {
  const e = Object.entries(m).filter(([, v]) => v);
  return e.length > 0 ? Object.fromEntries(e) : undefined;
};

/** The request the controller is asked to plan or start with; empty choices are left out. */
export function requestOf(f: UpdateForm): UpdateRequest {
  return {
    cluster: f.cluster,
    scope: f.scope,
    target_k3s: f.targetK3s.trim() || undefined,
    allow_low_quorum: f.allowLowQuorum || undefined,
    allow_minor_k3s: f.allowMinorK3s || undefined,
    auto_reboot: f.autoReboot, // always sent: the controller treats a missing value as on
    auto_rollback_failing: f.autoRollbackFailing || undefined,
    confirmed_api_host: f.api || undefined,
    confirmed_netboot: onlyTrue(f.netboot),
    confirmed_migrations: onlyTrue(f.migrations),
    accept_no_rollback: onlyTrue(f.noRollback),
  };
}

/** Whether Start can be offered: something to do, and nothing waiting for an answer. */
export function canStart(v: UpdatePlanView, f: UpdateForm): string | null {
  if (stepsOf(v).length === 0) return "Nothing to update right now.";
  const c = confirmationsNeeded(v, f.scope);
  if (c.api && !f.api) return "Confirm the node that serves this page first.";
  const asks = unansweredAsks(v, f.autoReboot);
  if (asks.length > 0) return "The plan still asks: " + asks.join("; ");
  const nb = c.netboot.find((n) => !f.netboot[n]);
  if (nb) return `Confirm ${nb} first: it boots from the network and may not come back without someone at the machine.`;
  const mig = c.migrations.find((m) => !f.migrations[m.node]);
  if (mig) return `Confirm the data-migrating packages on ${mig.node} first.`;
  return null;
}

/** The choices a plan is made from. Changing any of them makes the plan on screen out of date. */
export const PLANNED_FIELDS: (keyof UpdateForm)[] = ["cluster", "scope", "targetK3s", "allowLowQuorum", "allowMinorK3s", "autoReboot"];
export const invalidatesPlan = (patch: Partial<UpdateForm>) => PLANNED_FIELDS.some((k) => k in patch);

/** "1.34" of "v1.34.12+k3s1": the minor version, or "" when it cannot be read. */
export const k3sMinor = (v?: string | null): string => /^v?(\d+\.\d+)\./.exec(v ?? "")?.[1] ?? "";

/** A cluster rollback has started and not ended: it holds the update's nodes. */
export const clusterRollbackHolds = (r: Rollout): boolean => r.minor_back?.phase === "running" || r.minor_back?.phase === "failed";

/**
 * The whole cluster can be put back from this update's saved snapshots: it has ended, a K3s step changed a node that still
 * holds its restore point, and the K3s went up a minor version (or the target is not known, in which case the controller's
 * plan decides). One-node rollbacks cannot undo a minor version: the datastore has to go back with it.
 */
export function canRollBackCluster(r: Rollout): boolean {
  if (r.status !== "done" && r.status !== "aborted") return false;
  if (r.minor_back?.phase === "done") return false;
  const held = (r.nodes ?? []).filter((n) => n.step.k3s && n.changed && !n.rolled_back && !n.released && n.restore?.k3s_version);
  if (held.length === 0) return false;
  const target = k3sMinor(r.settings?.target_k3s);
  return !target || held.some((n) => k3sMinor(n.restore?.k3s_version) !== target);
}

/** The confirmation: the cluster's name typed exactly as the plan shows it. */
export const rollbackConfirmed = (typed: string, p: { type_to_confirm: string }): boolean => typed.trim() === p.type_to_confirm;

/** "3 hours", "2 days": how long ago a snapshot was taken, for people. */
export function ageWords(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const unit = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  if (s < 90) return "a minute";
  if (s < 3600 * 2) return unit(Math.round(s / 60), "minute");
  if (s < 86400 * 2) return unit(Math.round(s / 3600), "hour");
  return unit(Math.round(s / 86400), "day");
}

/** Puts keyboard focus on the confirmation's field when it opens; nothing happens before the field exists. */
export function focusConfirmation(field: { focus: () => void } | null): void {
  field?.focus();
}

export type NodeState = "done" | "updating" | "failed" | "waiting" | "skipped" | "rolledBack" | "rollingBack";

/**
 * Which count a node belongs to. The order is the one `nodeLine` uses, so the words and the counts never disagree.
 * A node is "done" only when it was updated and is still updated (a node let go after its update is done too).
 * One that is being put back, was put back, or was skipped is not done and gets its own count.
 */
export function nodeState(ns: NodeProgress, index: number, r: Pick<Rollout, "status" | "cursor">): NodeState {
  if (ns.rollback_active) return "rollingBack";
  if (ns.rolled_back) return "rolledBack";
  if (ns.rollback_err) return "failed";
  if (ns.released) return "done";
  if (ns.skipped) return "skipped";
  if (ns.phase >= PHASE_DONE) return "done";
  if (ns.err) return "failed";
  if (index === r.cursor && r.status === "running") return "updating";
  return "waiting";
}

/** How much of its update stands for one node, 0 to 1: its share of the eleven steps, nothing for a node that was skipped or is not updated any more. */
export function nodeFraction(ns: NodeProgress, state: NodeState): number {
  if (state === "skipped" || state === "rolledBack" || state === "rollingBack") return 0;
  if (state === "done") return 1;
  return Math.min(1, Math.max(0, ns.phase / PHASE_DONE));
}

export interface RolloutProgress { fraction: number; counts: Record<NodeState, number>; total: number; allDone: boolean }

/** The whole update as one fraction of updates that stand, and a count per state. Skipped and rolled back nodes never push it towards 100%. */
export function rolloutProgress(r: Pick<Rollout, "status" | "cursor" | "nodes">): RolloutProgress {
  const nodes = r.nodes ?? [];
  const counts: Record<NodeState, number> = { done: 0, updating: 0, failed: 0, waiting: 0, skipped: 0, rolledBack: 0, rollingBack: 0 };
  let sum = 0;
  nodes.forEach((n, i) => { const s = nodeState(n, i, r); counts[s]++; sum += nodeFraction(n, s); });
  return { fraction: nodes.length === 0 ? 0 : sum / nodes.length, counts, total: nodes.length, allDone: nodes.length > 0 && counts.done === nodes.length };
}

/** The colour of the whole bar: red if a node failed; green only when the update finished and every node is done; amber when it was stopped or finished with nodes not updated; blue while it goes. */
export function overallTone(r: Pick<Rollout, "status">, p: RolloutProgress): "bad" | "ok" | "warn" | "info" {
  if (p.counts.failed > 0) return "bad";
  if (r.status === "done") return p.allDone ? "ok" : "warn";
  if (r.status === "aborted") return "warn";
  return "info";
}
