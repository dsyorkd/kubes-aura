import { describe, expect, it } from "vitest";
import type { PiNode } from "@/api/types";
import { justStarting, needsAttention, nodeStatusLabel } from "./fleetState";

const node = (id: number, status: string) => ({ id, name: `n${id}`, status }) as unknown as PiNode;

describe("fleet state on the dashboard", () => {
  it("calls a joined node that is not in a cluster available, not discovered", () => {
    expect(nodeStatusLabel("discovered")).toBe("available");
    expect(nodeStatusLabel("not_ready")).toBe("not ready");
    expect(nodeStatusLabel("ready")).toBe("ready");
  });

  it("does not list a node that is only waiting to be used under needs attention", () => {
    const list = [node(1, "discovered"), node(2, "ready"), node(3, "failed"), node(4, "not_ready")];
    expect(needsAttention(list).map((n) => n.id)).toEqual([3, 4]);
  });

  it("is just starting with the machine's own node and no cluster, and not once something is built", () => {
    expect(justStarting([node(1, "discovered")], 0)).toBe(true);
    expect(justStarting([], 0)).toBe(true);
    expect(justStarting([node(1, "discovered"), node(2, "discovered")], 0)).toBe(false);
    expect(justStarting([node(1, "ready")], 1)).toBe(false);
  });
});
