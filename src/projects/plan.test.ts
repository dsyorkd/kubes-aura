import { describe, expect, it } from "vitest";
import type { Cluster, PiNode } from "@/api/types";
import { PRESETS, freeNodes, nextAction, nodesNeeded, planProblems, progressPercent, suggestPlan, type Plan } from "./plan";

const GB = 1024 ** 3;
const pi = (id: number, gb: number, extra: Partial<PiNode> = {}) => ({ id, name: `pi${id}`, memory: gb * GB, status: "ready", ...extra } as PiNode);
const cl = (status: Cluster["status"], extra: Partial<Cluster> = {}) => ({ id: 7, name: "lab", status, ...extra } as Cluster);
const preset = (id: string) => PRESETS.find((p) => p.id === id)!;

describe("suggestPlan", () => {
  it("makes the biggest Pi the control plane and the next biggest the workers", () => {
    const p = suggestPlan(preset("trio"), [pi(1, 2), pi(2, 8), pi(3, 4), pi(4, 1)], "lab");
    expect(p.controlPlane).toBe(2);
    expect(p.workers).toEqual([3, 1]);
  });
  it("skips broken Pis and Pis in other clusters", () => {
    const nodes = [pi(1, 8, { status: "failed" }), pi(2, 4, { cluster_id: 99 }), pi(3, 2)];
    expect(freeNodes(nodes).map((n) => n.id)).toEqual([3]);
    expect(suggestPlan(preset("single"), nodes, "lab").controlPlane).toBe(3);
  });
  it("counts the Pis a layout needs", () => {
    expect(nodesNeeded(preset("single"))).toBe(1);
    expect(nodesNeeded(preset("homelab"))).toBe(4);
  });
});

describe("planProblems", () => {
  const nodes = [pi(1, 4), pi(2, 2)];
  it("accepts a good plan", () => {
    expect(planProblems({ name: "lab", controlPlane: 1, workers: [2] }, nodes, { ...preset("trio"), workers: 1 })).toEqual([]);
  });
  it("says how many Pis are missing", () => {
    const plan = suggestPlan(preset("trio"), nodes, "lab");
    expect(planProblems(plan, nodes, preset("trio"))).toContain("Needs 1 more Pi. Add one, or pick a smaller layout.");
  });
  it("rejects bad names, overlaps and vanished Pis", () => {
    const p = planProblems({ name: "bad name!", controlPlane: 1, workers: [1, 9] }, nodes, preset("custom"));
    expect(p.join(" ")).toMatch(/Cluster name/);
    expect(p.join(" ")).toMatch(/both control plane and worker/);
    expect(p.join(" ")).toMatch(/no longer available/);
    expect(planProblems({ name: "lab", workers: [] }, nodes, preset("custom"))).toContain("Pick a Pi for the control plane.");
  });
});

describe("nextAction", () => {
  const plan: Plan = { name: "lab", controlPlane: 1, workers: [2, 3] };
  const nodes = (over: Partial<PiNode>[] = [{}, {}, {}]) => [pi(1, 4, over[0]), pi(2, 2, over[1]), pi(3, 2, over[2])];

  it("walks create, bootstrap, wait, join, join, done", () => {
    expect(nextAction(plan, [], nodes())).toEqual({ kind: "create" });
    expect(nextAction(plan, [cl("pending")], nodes())).toEqual({ kind: "bootstrap", clusterId: 7, nodeId: 1 });
    expect(nextAction(plan, [cl("provisioning")], nodes())).toMatchObject({ kind: "wait" });
    expect(nextAction(plan, [cl("active")], nodes())).toEqual({ kind: "join", clusterId: 7, nodeId: 2 });
    expect(nextAction(plan, [cl("active")], nodes([{ cluster_id: 7 }, { cluster_id: 7, status: "provisioning" }, {}]))).toMatchObject({ kind: "wait" });
    expect(nextAction(plan, [cl("active")], nodes([{ cluster_id: 7 }, { cluster_id: 7 }, {}]))).toEqual({ kind: "join", clusterId: 7, nodeId: 3 });
    expect(nextAction(plan, [cl("active")], nodes([{ cluster_id: 7 }, { cluster_id: 7 }, { cluster_id: 7 }]))).toEqual({ kind: "done", clusterId: 7 });
  });
  it("offers a retry when the install failed, with the controller's reason", () => {
    const a = nextAction(plan, [cl("failed", { status_message: "no network" })], nodes());
    expect(a).toMatchObject({ kind: "failed", reason: "no network", retry: { kind: "bootstrap", clusterId: 7, nodeId: 1 } });
  });
  it("reports a worker that failed to join", () => {
    const a = nextAction(plan, [cl("active")], nodes([{ cluster_id: 7 }, { cluster_id: 7, status: "failed" }, {}]));
    expect(a).toMatchObject({ kind: "failed", reason: "pi2 could not join the cluster." });
  });
  it("is done straight away for a single-Pi plan once active", () => {
    expect(nextAction({ name: "lab", controlPlane: 1, workers: [] }, [cl("degraded")], nodes())).toEqual({ kind: "done", clusterId: 7 });
  });
});

describe("progressPercent", () => {
  const plan: Plan = { name: "lab", controlPlane: 1, workers: [2] };
  it("moves from 0 to 100", () => {
    expect(progressPercent(plan, [], [pi(1, 4), pi(2, 2)])).toBe(0);
    expect(progressPercent(plan, [cl("provisioning")], [pi(1, 4), pi(2, 2)])).toBe(33);
    expect(progressPercent(plan, [cl("active")], [pi(1, 4), pi(2, 2)])).toBe(67);
    expect(progressPercent(plan, [cl("active")], [pi(1, 4), pi(2, 2, { cluster_id: 7 })])).toBe(100);
  });
});
