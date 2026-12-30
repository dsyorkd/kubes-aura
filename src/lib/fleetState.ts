import type { PiNode } from "@/api/types";

/** What a node's status is called on screen. A node that has joined but is not in a cluster is simply available. */
export const nodeStatusLabel = (status: string): string => (status === "discovered" ? "available" : status.replace(/_/g, " "));

/** The nodes worth a person's attention: a node that is only waiting to be used is not one of them. */
export const needsAttention = (nodes: PiNode[]): PiNode[] => nodes.filter((n) => n.status !== "ready" && n.status !== "discovered");

/**
 * True while there is nothing built yet: no cluster, and at most one node. The machine that serves the UI is always a
 * node itself, so a fresh install has exactly one.
 */
export const justStarting = (nodes: PiNode[], clusters: number): boolean => clusters === 0 && nodes.length <= 1;

/** Counts of nodes by what a person cares about: working, still starting, needing a look, or just waiting to be used. */
export function statusCounts(nodes: PiNode[]): { ready: number; starting: number; attention: number; available: number } {
  const c = { ready: 0, starting: 0, attention: 0, available: 0 };
  for (const n of nodes) {
    if (n.status === "ready") c.ready++;
    else if (n.status === "discovered") c.available++;
    else if (n.status === "provisioning") c.starting++;
    else c.attention++;
  }
  return c;
}
