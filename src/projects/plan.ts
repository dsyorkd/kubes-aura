import type { Cluster, PiNode } from "@/api/types";

export interface Preset {
  id: string;
  title: string;
  blurb: string;
  /** Number of worker Pis besides the control plane; null means the user chooses. */
  workers: number | null;
  badge?: string;
}

export const PRESETS: Preset[] = [
  { id: "single", title: "One Pi", blurb: "The control plane also runs your apps. The quickest way to see Kubernetes work.", workers: 0, badge: "Quickest" },
  { id: "pair", title: "Pair", blurb: "One control plane and one worker. The smallest cluster that really spreads work.", workers: 1 },
  { id: "trio", title: "Starter trio", blurb: "One control plane and two workers. Enough to watch Kubernetes spread and recover work.", workers: 2, badge: "Popular" },
  { id: "homelab", title: "Homelab four", blurb: "One control plane and three workers, for heavier projects and failover experiments.", workers: 3 },
  { id: "wide", title: "Homelab five", blurb: "One control plane and four workers: room for several real projects side by side.", workers: 4 },
  { id: "custom", title: "Custom", blurb: "Choose exactly which Pis do what.", workers: null },
];

/** Which Pi does what in the cluster being built. */
export interface Plan {
  name: string;
  controlPlane?: number;
  workers: number[];
}

const byMemoryDesc = (a: PiNode, b: PiNode) => b.memory - a.memory;
const usable = (n: PiNode) => n.status !== "failed" && n.status !== "unknown";

/** Registered Pis that are free to use: not already part of another cluster. */
export const freeNodes = (nodes: PiNode[], clusterId?: number) =>
  nodes.filter((n) => usable(n) && (n.cluster_id === undefined || n.cluster_id === null || n.cluster_id === clusterId));

/** The biggest Pi becomes the control plane and the next biggest become workers. */
export function suggestPlan(preset: Preset, nodes: PiNode[], name: string): Plan {
  const pool = [...freeNodes(nodes)].sort(byMemoryDesc);
  const want = preset.workers ?? 0;
  return { name, controlPlane: pool[0]?.id, workers: pool.slice(1, 1 + want).map((n) => n.id) };
}

/** Pis a preset needs in total. */
export const nodesNeeded = (preset: Preset) => 1 + (preset.workers ?? 0);

/** Plain-words problems that stop the plan from being built; empty means ready. */
export function planProblems(plan: Plan, nodes: PiNode[], preset: Preset): string[] {
  const problems: string[] = [];
  const pool = freeNodes(nodes);
  const known = (id: number) => pool.some((n) => n.id === id);
  if (plan.controlPlane === undefined) problems.push("Pick a Pi for the control plane.");
  else if (!known(plan.controlPlane)) problems.push("The control plane Pi is no longer available.");
  if (plan.workers.includes(plan.controlPlane ?? -1)) problems.push("A Pi can't be both control plane and worker.");
  if (new Set(plan.workers).size !== plan.workers.length) problems.push("A worker is picked twice.");
  if (plan.workers.some((id) => !known(id))) problems.push("A worker Pi is no longer available.");
  if (preset.workers !== null && plan.workers.length < preset.workers) {
    const missing = preset.workers - plan.workers.length;
    problems.push(`Needs ${missing} more ${missing === 1 ? "Pi" : "Pis"}. Add one, or pick a smaller layout.`);
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/.test(plan.name)) problems.push("Cluster name: letters, digits, dots, hyphens or underscores.");
  return problems;
}

export type Action =
  | { kind: "create" }
  | { kind: "bootstrap"; clusterId: number; nodeId: number }
  | { kind: "join"; clusterId: number; nodeId: number }
  | { kind: "wait"; reason: string }
  | { kind: "failed"; reason: string; retry?: { kind: "bootstrap"; clusterId: number; nodeId: number } }
  | { kind: "done"; clusterId: number };

/**
 * What to do next to build the plan, decided only from what the controller
 * reports. Running it again after any change is safe, which is what lets a
 * page reload or a second browser pick up where the first stopped.
 */
export function nextAction(plan: Plan, clusters: Cluster[], nodes: PiNode[]): Action {
  const cluster = clusters.find((c) => c.name === plan.name);
  if (!cluster) return { kind: "create" };
  const cp = plan.controlPlane;
  if (cp === undefined) return { kind: "failed", reason: "No control plane chosen." };
  const retry = { kind: "bootstrap" as const, clusterId: cluster.id, nodeId: cp };

  switch (cluster.status) {
    case "pending":
      return retry;
    case "provisioning":
      return { kind: "wait", reason: "Installing Kubernetes on the control plane." };
    case "failed":
      return { kind: "failed", reason: cluster.status_message || "The install did not finish.", retry };
    case "maintenance":
      return { kind: "wait", reason: "The cluster is in maintenance." };
  }

  // active or degraded: bring the workers in, one at a time
  const workers = plan.workers.map((id) => nodes.find((n) => n.id === id)).filter((n): n is PiNode => !!n);
  const failedWorker = workers.find((n) => n.cluster_id === cluster.id && n.status === "failed");
  if (failedWorker) return { kind: "failed", reason: `${failedWorker.name} could not join the cluster.` };
  const joining = workers.find((n) => n.cluster_id === cluster.id && n.status === "provisioning");
  if (joining) return { kind: "wait", reason: `${joining.name} is joining.` };
  const next = workers.find((n) => n.cluster_id !== cluster.id);
  if (next) return { kind: "join", clusterId: cluster.id, nodeId: next.id };
  return { kind: "done", clusterId: cluster.id };
}

/** 0 to 100 for a progress bar: one unit for the cluster, one for the control plane, one per worker. */
export function progressPercent(plan: Plan, clusters: Cluster[], nodes: PiNode[]): number {
  const cluster = clusters.find((c) => c.name === plan.name);
  const total = 2 + plan.workers.length;
  let done = 0;
  if (cluster) done += 1;
  if (cluster && (cluster.status === "active" || cluster.status === "degraded")) done += 1;
  for (const id of plan.workers) {
    const n = nodes.find((x) => x.id === id);
    if (cluster && n && n.cluster_id === cluster.id && n.status === "ready") done += 1;
  }
  return Math.round((done / total) * 100);
}
