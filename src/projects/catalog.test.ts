import { describe, expect, it } from "vitest";
import { PROJECTS } from "./catalog";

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

describe("the two-tier web project", () => {
  it("is built by the same page as the three-tier one", () => {
    const p = PROJECTS.find((x) => x.id === "web-db")!;
    expect(p.nodeDeploy).toBe(true);
    expect(p.path).toBeUndefined();
  });
});
