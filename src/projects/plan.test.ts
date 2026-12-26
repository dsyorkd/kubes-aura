import { describe, expect, it } from "vitest";
import type { Cluster, PiNode } from "@/api/types";
import { PRESETS, STALL_MS, failedBuilds, freeNodes, isStalled, nextAction, nodesNeeded, planProblems, plannedNodes, progressPercent, suggestPlan, type Plan } from "./plan";

const GB = 1024 ** 3;
const pi = (id: number, gb: number, extra: Partial<PiNode> = {}) => ({ id, name: `pi${id}`, memory: gb * GB, status: "ready", ...extra } as PiNode);
const cl = (status: Cluster["status"], extra: Partial<Cluster> = {}) => ({ id: 7, name: "lab", status, ...extra } as Cluster);
const preset = (id: string) => PRESETS.find((p) => p.id === id)!;

describe("suggestPlan", () => {
  it("makes the biggest node the control plane and the next biggest the workers", () => {
    const p = suggestPlan(preset("trio"), [pi(1, 2), pi(2, 8), pi(3, 4), pi(4, 1)], "lab");
    expect(p.controlPlane).toBe(2);
    expect(p.workers).toEqual([3, 1]);
  });
  it("skips broken nodes and nodes in other clusters", () => {
    const nodes = [pi(1, 8, { status: "failed" }), pi(2, 4, { cluster_id: 99 }), pi(3, 2)];
    expect(freeNodes(nodes).map((n) => n.id)).toEqual([3]);
    expect(suggestPlan(preset("single"), nodes, "lab").controlPlane).toBe(3);
  });
  it("counts the nodes a layout needs", () => {
    expect(nodesNeeded(preset("single"))).toBe(1);
    expect(nodesNeeded(preset("homelab"))).toBe(4);
  });
});

describe("planProblems", () => {
  const nodes = [pi(1, 4), pi(2, 2)];
  it("accepts a good plan", () => {
    expect(planProblems({ name: "lab", controlPlane: 1, extraServers: [], workers: [2] }, nodes, { ...preset("trio"), workers: 1 })).toEqual([]);
  });
  it("says how many nodes are missing", () => {
    const plan = suggestPlan(preset("trio"), nodes, "lab");
    expect(planProblems(plan, nodes, preset("trio"))).toContain("Needs 1 more node. Add one, or pick a smaller layout.");
  });
  it("rejects bad names, overlaps and vanished nodes", () => {
    const p = planProblems({ name: "bad name!", controlPlane: 1, extraServers: [], workers: [1, 9] }, nodes, preset("custom"));
    expect(p.join(" ")).toMatch(/Cluster name/);
    expect(p.join(" ")).toMatch(/one job/);
    expect(p.join(" ")).toMatch(/no longer available/);
    expect(planProblems({ name: "lab", extraServers: [], workers: [] }, nodes, preset("custom"))).toContain("Pick a node for the control plane.");
  });
});

describe("nextAction", () => {
  const plan: Plan = { name: "lab", controlPlane: 1, extraServers: [], workers: [2, 3] };
  const nodes = (over: Partial<PiNode>[] = [{}, {}, {}]) => [pi(1, 4, over[0]), pi(2, 2, over[1]), pi(3, 2, over[2])];

  it("walks create, bootstrap, wait, join, join, done", () => {
    expect(nextAction(plan, [], nodes())).toEqual({ kind: "create" });
    expect(nextAction(plan, [cl("pending")], nodes())).toEqual({ kind: "bootstrap", clusterId: 7, nodeId: 1, ha: false });
    expect(nextAction(plan, [cl("provisioning")], nodes())).toMatchObject({ kind: "wait" });
    expect(nextAction(plan, [cl("active")], nodes())).toEqual({ kind: "join", clusterId: 7, nodeId: 2, role: "worker" });
    expect(nextAction(plan, [cl("active")], nodes([{ cluster_id: 7 }, { cluster_id: 7, status: "provisioning" }, {}]))).toMatchObject({ kind: "wait" });
    expect(nextAction(plan, [cl("active")], nodes([{ cluster_id: 7 }, { cluster_id: 7 }, {}]))).toEqual({ kind: "join", clusterId: 7, nodeId: 3, role: "worker" });
    expect(nextAction(plan, [cl("active")], nodes([{ cluster_id: 7 }, { cluster_id: 7 }, { cluster_id: 7 }]))).toEqual({ kind: "done", clusterId: 7 });
  });
  it("offers a retry when the install failed, with the controller's reason", () => {
    const a = nextAction(plan, [cl("failed", { status_message: "no network" })], nodes());
    expect(a).toMatchObject({ kind: "failed", reason: "no network", retry: { kind: "bootstrap", clusterId: 7, nodeId: 1, ha: false } });
  });
  it("reports a worker that failed to join, and offers to send just that node again", () => {
    const a = nextAction(plan, [cl("active")], nodes([{ cluster_id: 7 }, { cluster_id: 7, status: "failed" }, {}]));
    expect(a).toMatchObject({ kind: "failed", reason: "pi2 could not join the cluster.", retry: { kind: "join", clusterId: 7, nodeId: 2, role: "worker" } });
  });
  it("waits for nodes the controller is going to join, and does not send them from the page", () => {
    const planned = cl("active", { planned_nodes: [{ node_id: 2, role: "worker" }, { node_id: 3, role: "worker" }] });
    expect(nextAction(plan, [planned], nodes([{ cluster_id: 7 }, {}, {}]))).toMatchObject({
      kind: "wait", reason: "pi2 is waiting its turn to join.", join: { kind: "join", clusterId: 7, nodeId: 2, role: "worker" },
    });
    expect(nextAction(plan, [cl("active", { planned_nodes: [] })], nodes([{ cluster_id: 7 }, {}, {}]))).toMatchObject({ kind: "join", nodeId: 2 });
  });
  it("says a wait has gone on too long only after more than the controller's own install limit", () => {
    expect(isStalled(1000, 1000 + STALL_MS)).toBe(false);
    expect(isStalled(1000, 1001 + STALL_MS)).toBe(true);
    expect(STALL_MS).toBeGreaterThan(20 * 60 * 1000);
  });
  it("lists the nodes in joining order for the controller: first server, more servers, workers", () => {
    expect(plannedNodes({ name: "lab", controlPlane: 1, extraServers: [2], workers: [3, 4] })).toEqual([
      { node_id: 1, role: "master" }, { node_id: 2, role: "master" }, { node_id: 3, role: "worker" }, { node_id: 4, role: "worker" },
    ]);
    expect(plannedNodes({ name: "lab", extraServers: [], workers: [] })).toEqual([]);
  });
  it("is done straight away for a single-node plan once active", () => {
    expect(nextAction({ name: "lab", controlPlane: 1, extraServers: [], workers: [] }, [cl("degraded")], nodes())).toEqual({ kind: "done", clusterId: 7 });
  });
});

describe("progressPercent", () => {
  const plan: Plan = { name: "lab", controlPlane: 1, extraServers: [], workers: [2] };
  it("moves from 0 to 100", () => {
    expect(progressPercent(plan, [], [pi(1, 4), pi(2, 2)])).toBe(0);
    expect(progressPercent(plan, [cl("provisioning")], [pi(1, 4), pi(2, 2)])).toBe(33);
    expect(progressPercent(plan, [cl("active")], [pi(1, 4), pi(2, 2)])).toBe(67);
    expect(progressPercent(plan, [cl("active")], [pi(1, 4), pi(2, 2, { cluster_id: 7 })])).toBe(100);
  });
});

describe("multi-server (HA) plans", () => {
  const ha = PRESETS.find((p) => p.id === "ha3w2")!;
  const nodes = [pi(1, 8), pi(2, 4), pi(3, 4), pi(4, 2), pi(5, 2)];

  it("suggests three servers then the workers", () => {
    const p = suggestPlan(ha, nodes, "lab");
    expect(p.controlPlane).toBe(1);
    expect(p.extraServers).toEqual([2, 3]);
    expect(p.workers).toEqual([4, 5]);
    expect(nodesNeeded(ha)).toBe(5);
    expect(planProblems(p, nodes, ha)).toEqual([]);
  });
  it("needs enough nodes for the servers", () => {
    const p = suggestPlan(ha, nodes.slice(0, 2), "lab");
    expect(planProblems(p, nodes.slice(0, 2), ha).join(" ")).toMatch(/more control plane/);
  });
  it("asks for an odd number of servers", () => {
    const even = { name: "lab", controlPlane: 1, extraServers: [2], workers: [] as number[] };
    expect(planProblems(even, nodes, { ...ha, servers: 2, workers: 0 }).join(" ")).toMatch(/odd number/);
  });
  it("bootstraps with ha, then joins servers before workers", () => {
    const plan: Plan = { name: "lab", controlPlane: 1, extraServers: [2, 3], workers: [4] };
    const ns = (over: Partial<PiNode>[]) => [pi(1, 8, over[0]), pi(2, 4, over[1]), pi(3, 4, over[2]), pi(4, 2, over[3])];
    expect(nextAction(plan, [cl("pending")], ns([]))).toEqual({ kind: "bootstrap", clusterId: 7, nodeId: 1, ha: true });
    expect(nextAction(plan, [cl("active")], ns([]))).toEqual({ kind: "join", clusterId: 7, nodeId: 2, role: "master" });
    expect(nextAction(plan, [cl("active")], ns([{ cluster_id: 7 }, { cluster_id: 7 }, {}, {}]))).toEqual({ kind: "join", clusterId: 7, nodeId: 3, role: "master" });
    expect(nextAction(plan, [cl("active")], ns([{ cluster_id: 7 }, { cluster_id: 7 }, { cluster_id: 7 }, {}]))).toEqual({ kind: "join", clusterId: 7, nodeId: 4, role: "worker" });
    expect(progressPercent(plan, [cl("active")], ns([{ cluster_id: 7 }, { cluster_id: 7 }]))).toBe(60);
  });
});

describe("a cluster that already has the plan's name", () => {
  const plan: Plan = { name: "homelab", controlPlane: 1, extraServers: [], workers: [2] };
  const old = { id: 9, name: "homelab", status: "active" } as never;
  const nodes = [pi(1, 4), pi(2, 2)];

  it("is refused at the review step", () => {
    expect(planProblems(plan, nodes, preset("pair"), [old]).join(" ")).toMatch(/already exists/);
    expect(planProblems(plan, nodes, preset("pair"), [])).toEqual([]);
  });
  it("is not the cluster this plan built once the created id is remembered", () => {
    const built = { ...plan, clusterId: 12 };
    const mine = { id: 12, name: "homelab", status: "active" } as never;
    expect(nextAction(built, [old, mine], nodes)).toMatchObject({ kind: "join", clusterId: 12 });
    expect(nextAction(built, [old], nodes)).toEqual({ kind: "create" }); // the remembered one is gone: never join the other
    expect(planProblems(built, nodes, preset("pair"), [old, mine])).toEqual([]);
  });
});

describe("failedBuilds", () => {
  const c = (id: number, status: string, description: string) => ({ id, name: `c${id}`, status, description }) as unknown as Cluster;
  it("finds the clusters this project started that failed, and no others", () => {
    const list = [
      c(1, "failed", "Built with the Kubernetes project"),
      c(2, "active", "Built with the Kubernetes project"),
      c(3, "failed", "made by hand"),
    ];
    expect(failedBuilds(list).map((x) => x.id)).toEqual([1]);
  });
});
