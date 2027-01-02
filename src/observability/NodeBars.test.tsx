// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PiNode } from "@/api/types";
import { NodeBars } from "./NodeBars";

const calls: string[] = [];
let answer: () => Promise<unknown> = () => Promise.resolve({});
vi.mock("@/api/client", async (orig) => {
  const real = await orig<typeof import("@/api/client")>();
  return { ...real, api: { ...real.api, get: (path: string) => { calls.push(path); return answer(); } } };
});
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const NOW = Date.now();
const node = (id: number, name: string, model: string, extra: Partial<PiNode> = {}) => ({ id, name, model, agent_state: "healthy", ...extra }) as PiNode;
const nodes = [node(1, "pi5-core", "Raspberry Pi 5"), node(2, "pi4-a", "Raspberry Pi 4"), node(3, "zero-b", "Raspberry Pi Zero 2 W"), node(4, "k3s-01", "amd64")];

async function show(ns: PiNode[]) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  const qc = new QueryClient();
  await act(async () => { root.render(<QueryClientProvider client={qc}><NodeBars nodes={ns} nowMs={NOW} /></QueryClientProvider>); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  return { host, done: () => { act(() => root.unmount()); host.remove(); } };
}

describe("NodeBars", () => {
  beforeEach(() => { calls.length = 0; });

  it("compares CPU and memory across nodes from one request, and says in words which nodes have nothing current", async () => {
    answer = () => Promise.resolve({ nodes: [
      { node_id: 1, t: NOW / 1000 - 30, cpu: 12, memory: 40 },
      { node_id: 2, t: NOW / 1000 - 40 * 60, cpu: 55, memory: 62 },
      { node_id: 4, t: NOW / 1000 - 10, cpu: 91, memory: 70 },
    ] });
    const { host, done } = await show(nodes);
    expect(calls).toEqual(["/metrics/nodes"]); // four nodes, one request
    const cpu = host.querySelector('ul[aria-label="CPU by node"]')!;
    expect(cpu.textContent).toContain("k3s-01");
    expect([...cpu.querySelectorAll("li span:first-child")].map((s) => s.textContent)).toEqual(["k3s-01", "pi5-core"]); // busiest first
    expect(cpu.textContent).not.toContain("pi4-a"); // stale: no bar
    expect(cpu.textContent).not.toContain("zero-b"); // no reading: no bar
    const quiet = host.querySelector('ul[aria-label="Nodes without a current reading"]')!.textContent!;
    expect(quiet).toContain("pi4-a: No new readings. Last was CPU 55%, memory 62%, 40 min ago");
    expect(quiet).toContain("zero-b: No readings yet");
    done();
  });

  it("leaves the chart out when the controller has no such route", async () => {
    answer = () => Promise.reject(new Error("404"));
    const { host, done } = await show(nodes);
    expect(host.textContent).toBe("");
    done();
  });

  it("shows nothing for an empty fleet", async () => {
    answer = () => Promise.resolve({ nodes: [] });
    const { host, done } = await show([]);
    expect(host.textContent).toBe("");
    done();
  });
});
