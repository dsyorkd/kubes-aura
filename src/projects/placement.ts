import type { Cluster, PiNode } from "@/api/types";
import type { Component, Project } from "./catalog";

import { GB } from "./format";

/**
 * Boards are sold by nominal size, but the kernel reports a little less: a 2 GB Pi shows about 1.8 GB and a
 * 4 GB Pi about 3.7 GB. Comparing against the sticker size without slack made good nodes look too small.
 */
const SLACK = 0.85;

/** The sticker size of a node's memory in GB (0.5 for a 512 MB board), or 0 if unknown. */
export function nominalGB(bytes: number): number {
  if (!bytes) return 0;
  const gb = bytes / GB;
  const sizes = [0.5, 1, 2, 3, 4, 6, 8, 12, 16, 32, 64];
  return sizes.find((s) => gb <= s * 1.05 && gb >= s * 0.8) ?? Math.round(gb);
}

/** "512 MB", "2 GB" or "unknown RAM" for plain-words messages. */
export function ramLabel(bytes: number): string {
  if (!bytes) return "unknown RAM";
  const gb = nominalGB(bytes);
  return gb < 1 ? "512 MB" : `${gb} GB`;
}

/** Whether a node has the memory a component needs. Unknown memory gets the benefit of the doubt for small needs. */
export function hasRam(node: PiNode, c: Component): boolean {
  if (c.minMemoryGB <= 0) return true;
  if (!node.memory) return c.minMemoryGB <= 1;
  return node.memory >= c.minMemoryGB * GB * SLACK;
}

/** Why a node can or cannot host a component, in words a hobbyist can act on. */
export interface Verdict {
  ok: boolean;
  /** Short reason; for a fit it can be an encouraging note. */
  reason: string;
}

const OFFLINE: Record<string, string> = {
  failed: "is in a failed state",
  unknown: "has not reported in yet",
};

export function verdict(c: Component, node: PiNode): Verdict {
  if (OFFLINE[node.status]) return { ok: false, reason: `${node.name} ${OFFLINE[node.status]}.` };
  if (!hasRam(node, c)) {
    return { ok: false, reason: `${node.name} has ${ramLabel(node.memory)}; ${c.role} needs ${c.minMemoryGB} GB or more.` };
  }
  if (!node.memory && c.minMemoryGB > 0) return { ok: true, reason: `${node.name} has not reported its RAM, so this is a guess.` };
  return { ok: true, reason: `${node.name} has ${ramLabel(node.memory)}.` };
}

/** Which node (by id) the user chose for each component, by index. Missing means "choose for me". */
export type Pins = Record<number, number | undefined>;

export interface Placed {
  component: Component;
  node?: PiNode;
  /** Set when the choice cannot work: either the pinned node is wrong, or nothing is left that fits. */
  problem?: string;
  /** True when the user picked this node rather than us. */
  pinned: boolean;
}

export interface NodePlan {
  ok: boolean;
  placed: Placed[];
  /** One plain sentence on what is wrong and what would fix it, empty when ok. */
  summary: string;
}

/**
 * Places each component on its own node. Nodes the user picked are honoured and checked; the rest are filled
 * hungriest first from the smallest node that still fits, which keeps the big nodes free.
 */
export function planOnNodes(comps: Component[], nodes: PiNode[], pins: Pins = {}): NodePlan {
  const placed: Placed[] = comps.map((component) => ({ component, pinned: false }));
  const taken = new Set<number>();

  comps.forEach((c, i) => {
    const id = pins[i];
    if (id === undefined) return;
    const node = nodes.find((n) => n.id === id);
    placed[i].pinned = true;
    if (!node) { placed[i].problem = "That node is no longer registered."; return; }
    placed[i].node = node;
    const v = verdict(c, node);
    if (!v.ok) placed[i].problem = v.reason;
    else if (taken.has(node.id)) placed[i].problem = `${node.name} is already used by another part. Each part needs its own node here.`;
    taken.add(node.id);
  });

  const pool = nodes.filter((n) => !taken.has(n.id) && verdict({ ...comps[0], minMemoryGB: 0 }, n).ok).sort((a, b) => a.memory - b.memory);
  const order = comps.map((_, i) => i).filter((i) => !placed[i].pinned).sort((a, b) => comps[b].minMemoryGB - comps[a].minMemoryGB);
  for (const i of order) {
    const idx = pool.findIndex((n) => hasRam(n, comps[i]));
    if (idx >= 0) placed[i].node = pool.splice(idx, 1)[0];
  }

  for (const p of placed) {
    if (p.node || p.problem) continue;
    p.problem = unplacedReason(p.component, nodes, taken, placed);
  }
  const bad = placed.filter((p) => p.problem);
  return { ok: bad.length === 0, placed, summary: bad.length === 0 ? "" : summarise(bad, nodes) };
}

/** Why a part found no node: not enough nodes at all, or enough nodes but too small. */
function unplacedReason(c: Component, nodes: PiNode[], taken: Set<number>, placed: Placed[]): string {
  const usableCount = nodes.filter((n) => verdict({ ...c, minMemoryGB: 0 }, n).ok).length;
  const bigEnough = nodes.filter((n) => verdict(c, n).ok);
  if (bigEnough.length === 0) {
    return usableCount === 0
      ? `No node is online to run the ${c.role}.`
      : `No node has the ${c.minMemoryGB} GB the ${c.role} needs. Your biggest has ${ramLabel(Math.max(...nodes.map((n) => n.memory)))}.`;
  }
  const used = new Set(placed.filter((p) => p.node).map((p) => p.node!.id));
  const free = bigEnough.filter((n) => !used.has(n.id) && !taken.has(n.id));
  return free.length === 0 ? `Every node big enough for the ${c.role} is already used by another part.` : `No node is left for the ${c.role}.`;
}

function summarise(bad: Placed[], nodes: PiNode[]): string {
  const small = bad.filter((p) => p.problem?.includes("needs") || p.problem?.includes("No node has"));
  if (small.length > 0) return `${small.length === 1 ? "One part needs" : `${small.length} parts need`} a bigger node than you have free. ${small[0].problem}`;
  const noneLeft = bad.filter((p) => !p.node);
  if (noneLeft.length > 0) {
    const n = noneLeft.length;
    return `${n === 1 ? "One part has" : `${n} parts have`} no node left. You have ${nodes.length} ${nodes.length === 1 ? "node" : "nodes"} and every part needs its own. Add ${n === 1 ? "one" : n}, deploy onto a Kubernetes cluster, or pick a smaller layout.`;
  }
  return bad[0].problem ?? "This plan cannot work yet.";
}

export interface ClusterPlan {
  cluster: Cluster;
  members: PiNode[];
  ok: boolean;
  reason: string;
}

const RUNNING = new Set(["active", "degraded"]);

/**
 * Kubernetes can put several parts on one node, so a cluster fits a project by total capacity rather than by node count:
 * the cluster must be running, the biggest part must fit on some member, and all parts together must fit in the members' memory.
 */
export function planOnCluster(comps: Component[], cluster: Cluster, nodes: PiNode[]): ClusterPlan {
  const members = nodes.filter((n) => n.cluster_id === cluster.id && !OFFLINE[n.status]);
  const fail = (reason: string): ClusterPlan => ({ cluster, members, ok: false, reason });
  if (!RUNNING.has(cluster.status)) return fail(`${cluster.name} is ${cluster.status}, so it can't take new work yet.`);
  if (members.length === 0) return fail(`${cluster.name} has no nodes that are online.`);
  const biggest = comps.reduce((m, c) => (c.minMemoryGB > m.minMemoryGB ? c : m), comps[0]);
  if (!members.some((n) => hasRam(n, biggest))) return fail(`No node in ${cluster.name} has the ${biggest.minMemoryGB} GB the ${biggest.role} needs.`);
  const need = comps.reduce((s, c) => s + Math.max(c.minMemoryGB, 0.5), 0);
  const have = members.reduce((s, n) => s + (n.memory ? n.memory / GB / SLACK : 1), 0);
  if (have < need) return fail(`${cluster.name} has about ${Math.floor(have)} GB across its nodes and this needs about ${Math.ceil(need)} GB.`);
  return { cluster, members, ok: true, reason: `${cluster.name} has room: ${members.length} ${members.length === 1 ? "node" : "nodes"}, Kubernetes decides where each part runs.` };
}

/** The one-line answer for a project card: where it can run right now. */
export function whereItFits(project: Project, nodes: PiNode[], clusters: Cluster[]): { ok: boolean; text: string } {
  const onNodes = planOnNodes(project.components, nodes);
  if (onNodes.ok) return { ok: true, text: `Fits on ${project.components.length === 1 ? "one node" : `${project.components.length} of your nodes`}` };
  const cl = clusters.map((c) => planOnCluster(project.components, c, nodes)).find((p) => p.ok);
  if (cl) return { ok: true, text: `Fits on cluster ${cl.cluster.name}` };
  return { ok: false, text: onNodes.summary };
}
