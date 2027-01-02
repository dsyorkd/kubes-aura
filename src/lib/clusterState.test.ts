import { describe, expect, it } from "vitest";
import type { Cluster, PiNode } from "@/api/types";
import { clusterCounts, clusterGroup, membersByCluster } from "./clusterState";

const cl = (status: string) => ({ status }) as Cluster;
const node = (id: number, role: "master" | "worker", cluster_id?: number) => ({ id, role, cluster_id }) as PiNode;

describe("cluster state", () => {
  it("puts every status in a bucket, and an unknown one in needs-a-look", () => {
    expect(["active", "pending", "provisioning", "degraded", "failed", "maintenance", "brand-new"].map(clusterGroup))
      .toEqual(["healthy", "starting", "starting", "attention", "attention", "attention", "attention"]);
  });
  it("counts clusters per bucket", () => {
    expect(clusterCounts([cl("active"), cl("active"), cl("provisioning"), cl("failed")])).toEqual({ healthy: 2, starting: 1, attention: 1 });
    expect(clusterCounts([])).toEqual({ healthy: 0, starting: 0, attention: 0 });
  });
  it("counts servers and workers per cluster and ignores nodes in none", () => {
    const m = membersByCluster([node(1, "master", 5), node(2, "worker", 5), node(3, "worker", 5), node(4, "master"), node(5, "worker", 9)]);
    expect(m.get(5)).toEqual({ servers: 1, workers: 2 });
    expect(m.get(9)).toEqual({ servers: 0, workers: 1 });
    expect(m.size).toBe(2);
  });
});
