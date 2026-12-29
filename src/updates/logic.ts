import type { NodeProgress, Rollout, UpdateFacts, UpdatePlanView, UpdateRequest, UpdateStep } from "./types";

/** The phases of one node, in the order the controller goes through them (index = phase number). */
export const PHASES = [
  "Waiting", "Checked", "Restore point saved", "Upgrade mode on", "Drained", "Packages upgraded", "K3s upgraded",
  "Restarted", "Back and Ready", "Uncordoned", "Verified", "Done",
];

const PHASE_DONE = 11;

export type Tone = "green" | "blue" | "amber" | "red" | "gray";

/** One line saying where a node is, in words and a tone for its badge. */
export function nodeLine(ns: NodeProgress, index: number, r: Pick<Rollout, "status" | "cursor">): { label: string; tone: Tone } {
  if (ns.rollback_active) return { label: "Rolling back", tone: "blue" };
  if (ns.rolled_back) return { label: "Rolled back", tone: "gray" };
  if (ns.rollback_err) return { label: "Rollback stopped: " + ns.rollback_err, tone: "red" };
  if (ns.released) return { label: "Let go (not rolled back)", tone: "gray" };
  if (ns.skipped) return { label: "Skipped", tone: "gray" };
  if (ns.phase >= PHASE_DONE) return { label: "Done", tone: "green" };
  if (ns.err) return { label: "Stopped: " + ns.err, tone: "red" };
  if (index === r.cursor && r.status === "running") return { label: "Updating: " + (ns.in_flight || PHASES[Math.min(ns.phase + 1, PHASE_DONE)]), tone: "blue" };
  if (index === r.cursor && r.status === "paused") return { label: "Next, after you resume", tone: "amber" };
  if (r.status === "aborted") return { label: "Not started", tone: "gray" };
  return { label: "Waiting", tone: "gray" };
}

/** A changed node that was not rolled back or let go can be rolled back from its restore point. */
export const canRollback = (ns: NodeProgress) => !!ns.changed && !ns.rolled_back && !ns.released && !ns.rollback_active;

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

export const stepsOf = (v: UpdatePlanView): UpdateStep[] => (v.plan.batches ?? []).flatMap((b) => b.steps ?? []);

/** What a step does, in a short phrase. */
export function stepSummary(s: UpdateStep): string {
  const parts: string[] = [];
  if (s.packages) parts.push(s.package_names && s.package_names.length > 0 ? `upgrade ${s.package_names.length} security package${s.package_names.length === 1 ? "" : "s"}` : "upgrade packages");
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
export function unansweredAsks(v: UpdatePlanView): string[] {
  const out: string[] = [];
  for (const s of stepsOf(v)) for (const a of s.needs_ask ?? []) if (!a.includes("serves the UI") && !a.includes("migrate data")) out.push(`${s.node}: ${a}`);
  return out;
}

export interface UpdateForm {
  cluster: string;
  scope: "security" | "all";
  targetK3s: string;
  allowLowQuorum: boolean;
  autoRollbackFailing: boolean;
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
  const asks = unansweredAsks(v);
  if (asks.length > 0) return "The plan still asks: " + asks.join("; ");
  const nb = c.netboot.find((n) => !f.netboot[n]);
  if (nb) return `Confirm ${nb} first: it boots from the network and may not come back without someone at the machine.`;
  const mig = c.migrations.find((m) => !f.migrations[m.node]);
  if (mig) return `Confirm the data-migrating packages on ${mig.node} first.`;
  return null;
}
