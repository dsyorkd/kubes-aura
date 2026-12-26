import type { Cluster, PiNode, PlannedNode } from "@/api/types";

export interface Preset {
  id: string;
  title: string;
  blurb: string;
  /** Number of worker nodes besides the control plane; null means the user chooses. */
  workers: number | null;
  /** Control plane servers in total. More than one makes a multi-server (HA) cluster. Default 1. */
  servers?: number;
  badge?: string;
}

export const PRESETS: Preset[] = [
  { id: "single", title: "One node", blurb: "The control plane also runs your apps. The quickest way to see Kubernetes work.", workers: 0, badge: "Quickest" },
  { id: "pair", title: "Pair", blurb: "One control plane and one worker. The smallest cluster that really spreads work.", workers: 1 },
  { id: "trio", title: "Starter trio", blurb: "One control plane and two workers. Enough to watch Kubernetes spread and recover work.", workers: 2, badge: "Popular" },
  { id: "homelab", title: "Homelab four", blurb: "One control plane and three workers, for heavier projects and failover experiments.", workers: 3 },
  { id: "wide", title: "Homelab five", blurb: "One control plane and four workers: room for several real projects side by side.", workers: 4 },
  { id: "ha3", title: "High availability", blurb: "Three control plane servers that keep running when one fails. Also run your apps. Needs a fixed address in front to be fully highly available.", workers: 0, servers: 3, badge: "HA" },
  { id: "ha3w2", title: "HA with workers", blurb: "Three control plane servers plus two workers: the layout of a small production cluster.", workers: 2, servers: 3, badge: "HA" },
  { id: "custom", title: "Custom", blurb: "Choose exactly which nodes do what.", workers: null },
];

/** Which node does what in the cluster being built. */
export interface Plan {
  name: string;
  controlPlane?: number;
  /** Further control plane servers; non-empty makes the cluster multi-server (HA). */
  extraServers: number[];
  workers: number[];
  /** The cluster this plan created, remembered so resuming never mistakes another cluster of the same name for it. */
  clusterId?: number;
}

/** How long the same wait may last before the page says so: longer than the controller's own 20 minute limit for one install. */
export const STALL_MS = 25 * 60 * 1000;

/** True when the page has been waiting on the same step for longer than STALL_MS. */
export function isStalled(since: number, now: number): boolean {
  return now - since > STALL_MS;
}

/** The nodes of a plan in the order the controller should join them: the first server, more servers, then workers. */
export function plannedNodes(plan: Plan): PlannedNode[] {
  const ids = (list: number[], role: PlannedNode["role"]) => list.map((node_id) => ({ node_id, role }));
  return [...(plan.controlPlane === undefined ? [] : ids([plan.controlPlane], "master")), ...ids(plan.extraServers, "master"), ...ids(plan.workers, "worker")];
}

/** The cluster this plan is building: the one it created, or (before the id was saved) the one with its name. */
export const clusterOf = (plan: Plan, clusters: Cluster[]) =>
  plan.clusterId !== undefined ? clusters.find((c) => c.id === plan.clusterId) : clusters.find((c) => c.name === plan.name);

/** A plan with no extra servers, for callers that only deal in workers. */
export const emptyPlan = (name: string): Plan => ({ name, extraServers: [], workers: [] });

const byMemoryDesc = (a: PiNode, b: PiNode) => b.memory - a.memory;
const usable = (n: PiNode) => n.status !== "failed" && n.status !== "unknown";

export const serversOf = (p: Preset) => p.servers ?? 1;

/** Registered nodes that are free to use: not already part of another cluster. */
/** The description the Kubernetes project gives the clusters it creates. */
export const BUILT_BY_PROJECT = "Built with the Kubernetes project";

/** Clusters this project started that did not finish: a build that failed leaves its cluster, and its nodes, behind. */
export const failedBuilds = (clusters: Cluster[]): Cluster[] => clusters.filter((c) => c.status === "failed" && c.description === BUILT_BY_PROJECT);

export const freeNodes = (nodes: PiNode[], clusterId?: number) =>
  nodes.filter((n) => usable(n) && (n.cluster_id === undefined || n.cluster_id === null || n.cluster_id === clusterId));

/** The biggest nodes become the control plane servers and the next biggest become workers. */
export function suggestPlan(preset: Preset, nodes: PiNode[], name: string): Plan {
  const pool = [...freeNodes(nodes)].sort(byMemoryDesc);
  const servers = serversOf(preset);
  const want = preset.workers ?? 0;
  return {
    name,
    controlPlane: pool[0]?.id,
    extraServers: pool.slice(1, servers).map((n) => n.id),
    workers: pool.slice(servers, servers + want).map((n) => n.id),
  };
}

/** Nodes a preset needs in total. */
export const nodesNeeded = (preset: Preset) => serversOf(preset) + (preset.workers ?? 0);

/** Plain-words problems that stop the plan from being built; empty means ready. */
export function planProblems(plan: Plan, nodes: PiNode[], preset: Preset, clusters: Cluster[] = []): string[] {
  const problems: string[] = [];
  // Before the build creates anything, a name that is already taken would join these nodes to someone else's cluster.
  if (plan.clusterId === undefined && clusters.some((c) => c.name === plan.name)) problems.push(`A cluster called "${plan.name}" already exists. Pick another name.`);
  const pool = freeNodes(nodes);
  const known = (id: number) => pool.some((n) => n.id === id);
  const all = [...(plan.controlPlane === undefined ? [] : [plan.controlPlane]), ...plan.extraServers, ...plan.workers];
  if (plan.controlPlane === undefined) problems.push("Pick a node for the control plane.");
  if (new Set(all).size !== all.length) problems.push("Each node can do only one job.");
  if (all.some((id) => !known(id))) problems.push("A chosen node is no longer available.");
  const wantServers = serversOf(preset);
  const haveServers = (plan.controlPlane === undefined ? 0 : 1) + plan.extraServers.length;
  if (plan.controlPlane !== undefined && haveServers < wantServers) {
    problems.push(`Needs ${wantServers - haveServers} more control plane ${wantServers - haveServers === 1 ? "node" : "nodes"}.`);
  }
  if (haveServers > 1 && haveServers % 2 === 0) {
    problems.push("Use an odd number of control plane servers (3 or 5) so they can still agree when one fails.");
  }
  if (preset.workers !== null && plan.workers.length < preset.workers) {
    const missing = preset.workers - plan.workers.length;
    problems.push(`Needs ${missing} more ${missing === 1 ? "node" : "nodes"}. Add one, or pick a smaller layout.`);
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/.test(plan.name)) problems.push("Cluster name: letters, digits, dots, hyphens or underscores.");
  return problems;
}

type BootstrapAction = { kind: "bootstrap"; clusterId: number; nodeId: number; ha: boolean };
type JoinAction = { kind: "join"; clusterId: number; nodeId: number; role: "worker" | "master" };

export type Action =
  | { kind: "create" }
  | BootstrapAction
  | JoinAction
  /** `join` is how to send the node from the page if the controller never gets to it. */
  | { kind: "wait"; reason: string; join?: JoinAction }
  | { kind: "failed"; reason: string; retry?: BootstrapAction | JoinAction }
  | { kind: "done"; clusterId: number };

/**
 * What to do next to build the plan, decided only from what the controller
 * reports. Running it again after any change is safe, which is what lets a
 * page reload or a second browser pick up where the first stopped. Extra
 * servers join one at a time before the workers, as K3s recommends.
 */
export function nextAction(plan: Plan, clusters: Cluster[], nodes: PiNode[]): Action {
  const cluster = clusterOf(plan, clusters);
  if (!cluster) return { kind: "create" };
  const cp = plan.controlPlane;
  if (cp === undefined) return { kind: "failed", reason: "No control plane chosen." };
  const ha = plan.extraServers.length > 0;
  const retry = { kind: "bootstrap" as const, clusterId: cluster.id, nodeId: cp, ha };

  switch (cluster.status) {
    case "pending":
      return retry;
    case "provisioning":
      return { kind: "wait", reason: "Installing Kubernetes on the first control plane server." };
    case "failed":
      return { kind: "failed", reason: cluster.status_message || "The install did not finish.", retry };
    case "maintenance":
      return { kind: "wait", reason: "The cluster is in maintenance." };
  }

  // active or degraded: bring the rest in, servers first, one at a time
  const find = (ids: number[]) => ids.map((id) => nodes.find((n) => n.id === id)).filter((n): n is PiNode => !!n);
  const members = [...find(plan.extraServers).map((n) => ({ n, role: "master" as const })), ...find(plan.workers).map((n) => ({ n, role: "worker" as const }))];
  const failedMember = members.find(({ n }) => n.cluster_id === cluster.id && n.status === "failed");
  if (failedMember) {
    return { kind: "failed", reason: `${failedMember.n.name} could not join the cluster.`, retry: { kind: "join", clusterId: cluster.id, nodeId: failedMember.n.id, role: failedMember.role } };
  }
  const joining = members.find(({ n }) => n.cluster_id === cluster.id && n.status === "provisioning");
  if (joining) return { kind: "wait", reason: `${joining.n.name} is joining.` };
  const next = members.find(({ n }) => n.cluster_id !== cluster.id);
  if (next) {
    // The controller joins the nodes it was given when the cluster was created, one after another, with this page
    // closed or open. Only a node it is not going to join (an older build of this page, or one it gave up on) is sent from here.
    if (cluster.planned_nodes?.some((p) => p.node_id === next.n.id)) return { kind: "wait", reason: `${next.n.name} is waiting its turn to join.`, join: { kind: "join", clusterId: cluster.id, nodeId: next.n.id, role: next.role } };
    return { kind: "join", clusterId: cluster.id, nodeId: next.n.id, role: next.role };
  }
  return { kind: "done", clusterId: cluster.id };
}

/** 0 to 100 for a progress bar: one unit for the cluster, one for the first server, one per other node. */
export function progressPercent(plan: Plan, clusters: Cluster[], nodes: PiNode[]): number {
  const cluster = clusterOf(plan, clusters);
  const others = [...plan.extraServers, ...plan.workers];
  const total = 2 + others.length;
  let done = 0;
  if (cluster) done += 1;
  if (cluster && (cluster.status === "active" || cluster.status === "degraded")) done += 1;
  for (const id of others) {
    const n = nodes.find((x) => x.id === id);
    if (cluster && n && n.cluster_id === cluster.id && n.status === "ready") done += 1;
  }
  return Math.round((done / total) * 100);
}
