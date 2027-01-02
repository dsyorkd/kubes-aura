// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NodeMetrics } from "./LiveMetrics";

let history: Record<string, { t: number; v: number }[]> = {};
vi.mock("@/auth/AuthContext", () => ({ useAuth: () => ({ can: () => true }) }));
vi.mock("@/api/client", async (orig) => {
  const real = await orig<typeof import("@/api/client")>();
  return { ...real, api: { ...real.api, get: (path: string) => {
    if (path === "/observe/sources") return Promise.resolve({ netdata_url: "" });
    if (path.includes("/metrics/history")) return Promise.resolve({ since: new Date(Date.now() - 3600_000).toISOString(), interval_seconds: 60, series: history });
    return Promise.reject(new Error("not part of this test"));
  } } };
});
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const now = () => Math.floor(Date.now() / 1000);
const pts = (lastAgoSeconds: number, v: number) => Array.from({ length: 10 }, (_, i) => ({ t: now() - lastAgoSeconds - (9 - i) * 60, v }));

async function show(agentState = "healthy") {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => { root.render(<QueryClientProvider client={new QueryClient()}><NodeMetrics nodeId={5} nodeName="pi5" agentState={agentState} /></QueryClientProvider>); });
  for (let i = 0; i < 100 && !host.textContent!.includes("CPU"); i++) await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  return { host, done: () => { act(() => root.unmount()); host.remove(); } };
}

describe("a node's history when its readings have stopped", () => {
  beforeEach(() => { history = {}; });

  it("shows current readings as before", async () => {
    history = { cpu: pts(30, 42), memory: pts(30, 60), net_in: pts(30, 125000) };
    const { host, done } = await show();
    expect(host.textContent).toContain("42%");
    expect(host.textContent).not.toContain("No new readings");
    done();
  });

  it("keeps the chart of the past but says the number is not current", async () => {
    history = { cpu: pts(20 * 60, 42), memory: pts(30, 60), net_in: pts(20 * 60, 125000), temp: pts(20 * 60, 55) };
    const { host, done } = await show();
    const t = host.textContent!;
    expect(t).toContain("No new readings. Last was 42%, 20 min ago"); // CPU: old
    expect(t).toContain("60%"); // memory is current
    expect(t).toContain("No new readings. Last was 55.0 °C, 20 min ago");
    expect(t).toContain("Network in");
    expect(t).toContain("No new readings (20 min ago)");
    expect(host.querySelector('[aria-label^="CPU usage, not current"]')).not.toBeNull(); // the history is still drawn
    expect(host.querySelector('[aria-label^="Memory usage"]')).not.toBeNull();
    done();
  });

  it("treats every reading as old when the agent cannot be reached, however fresh the last point", async () => {
    history = { cpu: pts(30, 42), memory: pts(30, 60) };
    const { host, done } = await show("unreachable");
    expect(host.textContent).toContain("No new readings. Last was 42%, 1 min ago");
    expect(host.textContent).toContain("No new readings. Last was 60%");
    done();
  });
});
