import { describe, expect, it } from "vitest";
import type { Cluster, PiNode } from "@/api/types";
import { PROJECTS, layoutComponents } from "./catalog";
import { nominalGB, planOnCluster, planOnNodes, verdict, whereItFits } from "./placement";

const GB = 1024 ** 3;
const MB = 1024 ** 2;
const node = (id: number, bytes: number, extra: Partial<PiNode> = {}) => ({ id, name: `n${id}`, memory: bytes, status: "ready", ...extra } as PiNode);
// Real boards report a little under their sticker size.
const pi2 = (id: number) => node(id, Math.round(1.8 * GB));
const pi4 = (id: number) => node(id, Math.round(3.7 * GB));
const zero = (id: number) => node(id, 416 * MB);
const project = (id: string) => PROJECTS.find((p) => p.id === id)!;
const cluster = (extra: Partial<Cluster> = {}) => ({ id: 7, name: "lab", status: "active", ...extra } as Cluster);

describe("memory", () => {
  it("recognises sticker sizes from what the kernel reports", () => {
    expect([416 * MB, 0.9 * GB, 1.8 * GB, 3.7 * GB, 7.6 * GB].map(nominalGB)).toEqual([0.5, 1, 2, 4, 8]);
  });
  it("lets a 2 GB board take a 2 GB part", () => {
    expect(verdict({ role: "database", blurb: "", minMemoryGB: 2 }, pi2(1)).ok).toBe(true);
  });
  it("explains a board that is too small", () => {
    const v = verdict({ role: "database", blurb: "", minMemoryGB: 2 }, zero(1));
    expect(v).toEqual({ ok: false, reason: "n1 has 512 MB; database needs 2 GB or more." });
  });
});

describe("planOnNodes", () => {
  const lb = project("web-db-lb").components;
  it("fits four parts on five mixed nodes, the case that used to say it needed one more", () => {
    const p = planOnNodes(lb, [zero(1), pi2(2), pi4(3), pi4(4), pi4(5)]);
    expect(p.ok).toBe(true);
    expect(p.placed.every((x) => x.node)).toBe(true);
    expect(p.placed.find((x) => x.component.role === "database")!.node!.id).toBe(2);
  });
  it("never uses an offline node and says why a node is too small", () => {
    const p = planOnNodes(lb, [zero(1), pi4(2), pi4(3), pi4(4), pi4(5, ) ].map((n, i) => (i === 4 ? { ...n, status: "failed" as const } : n)));
    expect(p.ok).toBe(false);
    expect(p.summary).toMatch(/no node left|needs/i);
  });
  it("says the nodes are too small, not that more are needed", () => {
    const p = planOnNodes(lb, [zero(1), zero(2), zero(3), zero(4), zero(5)]);
    expect(p.ok).toBe(false);
    expect(p.summary).toMatch(/bigger node/);
    expect(p.summary).not.toMatch(/Add /);
  });
  it("says to add nodes only when there truly are too few", () => {
    const p = planOnNodes(lb, [pi4(1), pi4(2), pi4(3)]);
    expect(p.summary).toMatch(/3 nodes and every part needs its own/);
  });
  it("honours a node the user picked and flags a bad pick", () => {
    const nodes = [zero(1), pi4(2), pi4(3)];
    const p = planOnNodes(project("web-db").components, nodes, { 0: 1 });
    expect(p.placed[0].node!.id).toBe(1);
    expect(p.placed[0].pinned).toBe(true);
    expect(p.placed[0].problem).toMatch(/512 MB/);
    expect(planOnNodes(project("web-db").components, nodes, { 0: 2, 1: 2 }).placed[1].problem).toMatch(/already used/);
  });
  it("sizes a layout's parts from the project", () => {
    const l = project("web-db-lb").layouts!.find((x) => x.id === "five")!;
    expect(layoutComponents(project("web-db-lb"), l).map((c) => c.role)).toEqual(["load balancer", "web server", "web server", "database", "database"]);
  });
});

describe("planOnCluster", () => {
  const db = project("web-db-lb").components;
  it("fits parts by capacity, so four parts can share two nodes", () => {
    const nodes = [pi4(1, ), pi4(2)].map((n) => ({ ...n, cluster_id: 7 }));
    expect(planOnCluster(db, cluster(), nodes).ok).toBe(true);
  });
  it("needs a running cluster with a big enough node", () => {
    const nodes = [zero(1), zero(2)].map((n) => ({ ...n, cluster_id: 7 }));
    expect(planOnCluster(db, cluster(), nodes).reason).toMatch(/2 GB the database/);
    expect(planOnCluster(db, cluster({ status: "provisioning" }), nodes).reason).toMatch(/provisioning/);
  });
  it("is the fallback in the card summary", () => {
    const nodes = [pi4(1), pi4(2)].map((n) => ({ ...n, cluster_id: 7 }));
    expect(whereItFits(project("web-db-lb"), nodes, [cluster()])).toEqual({ ok: true, text: "Fits on cluster lab" });
    expect(whereItFits(project("web-db-lb"), [], []).ok).toBe(false);
  });
});
