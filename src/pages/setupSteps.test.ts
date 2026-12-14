import { describe, expect, it } from "vitest";
import type { Cluster, PiNode } from "@/api/types";
import { clusterProgress, isFreshInstall, needsServer, setupSteps } from "./setupSteps";

const node = { id: 1 } as PiNode;
const cluster = (status: Cluster["status"]) => ({ id: 1, status } as Cluster);
const states = (n: PiNode[], c: Cluster[], led = false) => setupSteps(n, c, led).map((s) => s.state);

describe("setupSteps", () => {
  it("starts at the first step on a fresh install", () => {
    expect(states([], [])).toEqual(["current", "todo", "todo", "todo"]);
  });
  it("advances as things appear", () => {
    expect(states([node], [])).toEqual(["done", "current", "todo", "todo"]);
    expect(states([node], [cluster("pending")])).toEqual(["done", "done", "current", "todo"]);
    expect(states([node], [cluster("provisioning")])).toEqual(["done", "done", "current", "todo"]);
    expect(states([node], [cluster("active")])).toEqual(["done", "done", "done", "current"]);
    expect(states([node], [cluster("active")], true)).toEqual(["done", "done", "done", "done"]);
  });
  it("treats a failed install as still needing Kubernetes", () => {
    expect(states([node], [cluster("failed")])[2]).toBe("current");
  });
  it("keeps the first unfinished step current even if a later one is done", () => {
    expect(states([], [cluster("active")])).toEqual(["current", "done", "done", "todo"]);
  });
});

describe("helpers", () => {
  it("detects a fresh install", () => {
    expect(isFreshInstall([], [])).toBe(true);
    expect(isFreshInstall([node], [])).toBe(false);
  });
  it("knows which clusters need a server", () => {
    expect(needsServer(cluster("pending"))).toBe(true);
    expect(needsServer(cluster("failed"))).toBe(true);
    expect(needsServer(cluster("active"))).toBe(false);
  });
  it("describes progress in plain words", () => {
    expect(clusterProgress(cluster("provisioning"))).toMatch(/few minutes/);
  });
});
