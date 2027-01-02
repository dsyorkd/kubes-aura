import { describe, expect, it } from "vitest";
import type { LatestReading, PiNode } from "@/api/types";
import { barsFor, splitReadings } from "./readingSplit";

const NOW = 1_800_000_000_000;
const node = (id: number, name: string, extra: Partial<PiNode> = {}) => ({ id, name, agent_state: "healthy", ...extra }) as PiNode;
const at = (id: number, agoSeconds: number, cpu?: number, memory?: number): LatestReading => ({ node_id: id, t: NOW / 1000 - agoSeconds, cpu, memory });

describe("splitReadings", () => {
  it("draws nodes with a reading of the last five minutes and says so in words for the rest", () => {
    const nodes = [node(1, "pi5-core"), node(2, "pi4-a"), node(3, "zero-b"), node(4, "k3s-01"), node(5, "pi4-c", { agent_state: "unreachable" })];
    const { current, quiet } = splitReadings(nodes, [at(1, 60, 12, 40), at(2, 20 * 60, 42, 60), at(4, 10, 0, 70), at(5, 30, 90, 90)], NOW);
    expect(current.map((c) => c.name)).toEqual(["pi5-core", "k3s-01"]);
    expect(current.find((c) => c.name === "k3s-01")!.cpu).toBe(0); // a real zero stays a zero
    expect(quiet.map((q) => [q.name, q.text])).toEqual([
      ["pi4-a", "No new readings. Last was CPU 42%, memory 60%, 20 min ago"],
      ["zero-b", "No readings yet"],
      ["pi4-c", "No new readings. Last was CPU 90%, memory 90%, 1 min ago"], // an unreachable agent is not current however fresh
    ]);
  });
});

describe("barsFor", () => {
  it("orders busiest first and leaves out a node with no value for that metric", () => {
    const rows = [{ id: 1, name: "a", cpu: 10, memory: 50 }, { id: 2, name: "b", cpu: 80 }, { id: 3, name: "c", cpu: 80, memory: 20 }];
    expect(barsFor(rows, "cpu").map((b) => b.label)).toEqual(["b", "c", "a"]);
    expect(barsFor(rows, "memory").map((b) => b.label)).toEqual(["a", "c"]);
  });
});
