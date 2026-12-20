import { describe, expect, it } from "vitest";
import type { PiNode } from "@/api/types";
import { PROJECTS, fit, usableNodes } from "./catalog";

const GB = 1024 ** 3;
const pi = (id: number, gb: number, status: PiNode["status"] = "ready") => ({ id, name: `pi${id}`, memory: gb * GB, status } as PiNode);
const project = (id: string) => PROJECTS.find((p) => p.id === id)!;

describe("fit", () => {
  it("fits the starter project on a single node", () => {
    const f = fit(project("kubernetes"), [pi(1, 1)]);
    expect(f.ok).toBe(true);
    expect(f.assignments[0].node?.id).toBe(1);
  });
  it("needs more nodes than are registered", () => {
    const f = fit(project("web-db"), [pi(1, 4)]);
    expect(f.ok).toBe(false);
    expect(f.missing).toBe("Needs 1 more node.");
  });
  it("puts the hungry component on a node that has the RAM and keeps the big node free", () => {
    const f = fit(project("web-db"), [pi(1, 8), pi(2, 2)]);
    expect(f.ok).toBe(true);
    expect(f.assignments[0].node?.id).toBe(2); // database gets the smallest node that fits 2 GB
    expect(f.assignments[1].node?.id).toBe(1);
  });
  it("reports missing RAM", () => {
    const f = fit(project("web-db"), [pi(1, 1), pi(2, 1)]);
    expect(f.ok).toBe(false);
    expect(f.missing).toMatch(/2 GB or more/);
  });
  it("does not use a node twice or a broken node", () => {
    expect(fit(project("web-db-lb"), [pi(1, 4), pi(2, 4), pi(3, 4)]).ok).toBe(false);
    expect(usableNodes([pi(1, 4, "failed"), pi(2, 4)]).map((n) => n.id)).toEqual([2]);
  });
});

describe("layouts", () => {
  it("gives every project that cannot be started yet at least one layout", () => {
    for (const p of PROJECTS.filter((x) => !x.path)) expect(p.layouts?.length, p.id).toBeGreaterThan(0);
  });
  it("sizes a layout by its nodes", async () => {
    const { layoutSize } = await import("./catalog");
    const web = PROJECTS.find((p) => p.id === "web-db-lb")!.layouts!;
    expect(web.map(layoutSize)).toEqual([4, 5]);
  });
  it("has unique layout ids within a project", () => {
    for (const p of PROJECTS) {
      const ids = (p.layouts ?? []).map((l) => l.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
});
