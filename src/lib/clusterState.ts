import type { Cluster, PiNode } from "@/api/types";
import type { Tone } from "@/components/display";

/** Which of three buckets a cluster's status falls in, so the list can count and filter them the same way. */
export type ClusterGroup = "healthy" | "starting" | "attention";

export function clusterGroup(status: string): ClusterGroup {
  if (status === "active") return "healthy";
  if (status === "pending" || status === "provisioning") return "starting";
  return "attention"; // degraded, failed, maintenance, and anything a newer controller adds: a person should look
}

export const GROUP_LABEL: Record<ClusterGroup, string> = { healthy: "healthy", starting: "starting", attention: "needs a look" };
export const GROUP_TONE: Record<ClusterGroup, Tone> = { healthy: "ok", starting: "info", attention: "bad" };

export function clusterCounts(clusters: Cluster[]): Record<ClusterGroup, number> {
  const c: Record<ClusterGroup, number> = { healthy: 0, starting: 0, attention: 0 };
  for (const cl of clusters) c[clusterGroup(cl.status)]++;
  return c;
}

/** How many servers and workers of the node list belong to each cluster, by cluster id. */
export function membersByCluster(nodes: PiNode[]): Map<number, { servers: number; workers: number }> {
  const m = new Map<number, { servers: number; workers: number }>();
  for (const n of nodes) {
    if (n.cluster_id === undefined || n.cluster_id === null) continue;
    const e = m.get(n.cluster_id) ?? { servers: 0, workers: 0 };
    if (n.role === "master") e.servers++; else e.workers++;
    m.set(n.cluster_id, e);
  }
  return m;
}
