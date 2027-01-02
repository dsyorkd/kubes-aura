import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { FleetMetrics, FleetUsage, PiNode } from "@/api/types";
import Observability from "./Observability";
import { FLEET_RANGES } from "./nodeHistory";
import { RANGES } from "./metrics";

vi.mock("@/auth/AuthContext", () => ({ useAuth: () => ({ can: () => true }) }));
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });

const now = Math.floor(Date.now() / 1000);
const pts = (v: (i: number) => number) => Array.from({ length: 10 }, (_, i) => ({ t: now - (9 - i) * 60, v: v(i) }));
const node = (id: number, name: string, status: string): PiNode => ({ id, name, status, ip_address: `192.0.2.${id}`, role: "worker", last_seen: new Date().toISOString() }) as unknown as PiNode;
const nodes = [node(1, "pi5-core", "ready"), node(2, "pi4-lab", "ready"), node(3, "zero-sensor", "failed"), node(4, "k3s-01", "provisioning")];
const usage = { since: "", interval_seconds: 60, series: { cpu: pts((i) => 20 + i), memory: pts(() => 55), nodes: pts(() => 4) } } as unknown as FleetUsage;
const series = (latest: number) => ({ latest, points: pts(() => latest) });
const fleet: FleetMetrics = { source: "http://nd:19999", range_seconds: 600, hosts: [
  { host: "pi5-core", node_id: 1, node_name: "pi5-core", cpu: series(40), memory: series(95), net_in: series(1200), net_out: series(300) },
  { host: "k3s-01", node_id: 4, node_name: "k3s-01", cpu: series(10), memory: series(70), net_in: series(10), net_out: series(5) },
] };

function html(netdata: string, hosts = fleet.hosts) {
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  qc.setQueryData(["nodes"], { nodes, total: nodes.length });
  qc.setQueryData(["metrics", "history", FLEET_RANGES[1].seconds], usage);
  qc.setQueryData(["observe", "sources"], { netdata_url: netdata });
  qc.setQueryData(["observe", "metrics", RANGES[0].seconds], { ...fleet, hosts });
  return renderToString(<QueryClientProvider client={qc}><MemoryRouter><Observability /></MemoryRouter></QueryClientProvider>).split("<!-- -->").join("");
}

describe("Observe", () => {
  it("shows the fleet as stat cards, a state ring and the fleet usage cards with a range", () => {
    const out = html("");
    expect(out).toContain("Nodes ready");
    expect(out).toContain("2/4");
    expect(out).toContain("1 need a look");
    expect(out).toContain("Fleet CPU");
    expect(out).toContain("Fleet memory");
    expect(out).toContain("29%"); // the newest of the CPU series, 20 + 9
    expect(out).toContain("Fleet usage range");
    expect(out).toContain("Nodes by state");
    expect(out).toContain("zero-sensor"); // the per-node list is still there
  });

  it("keeps the rest of the page: the three signals, the tools to connect and the setup recipes", () => {
    const out = html("");
    expect(out).toContain("The three signals");
    expect(out).toContain("Your other tools");
    expect(out).toContain("Setup recipes made from your nodes");
    expect(out).toContain("Netdata address"); // nothing connected yet, so the form to connect it
  });

  it("turns the live totals into stat cards, coloured by load", () => {
    const out = html("http://nd:19999");
    expect(out).toContain("Average CPU");
    expect(out).toContain("25%"); // (40 + 10) / 2
    expect(out).toContain("Average memory");
    expect(out).toMatch(/Average memory[\s\S]*?text-amber-300[^>]*>83%/); // (95 + 70) / 2 is busy, so amber
    expect(out).toContain("across 2 machines");
    expect(out).toContain("Network in");
    expect(out).toContain("Use a different source");
  });

  it("counts only machines with a current reading, and says how many of how many", () => {
    const old = { latest: 99, points: [{ t: now - 30 * 60, v: 99 }] };
    const out = html("http://nd:19999", [...fleet.hosts, { host: "zero-sensor", node_id: 3, node_name: "zero-sensor", cpu: old, memory: old, net_in: old, net_out: old }]);
    expect(out).toContain("25%"); // still (40 + 10) / 2: the half-hour-old 99 is left out
    expect(out).toContain("across 2 of 3 machines");
    expect(out).toContain("CPU: no new readings. Last was 99%, 30 min ago"); // and the machine's own card says so instead of showing 99% as now
  });

  it("shows a dash, not 0.0 kbit/s, when no machine has a current reading", () => {
    const old = { latest: 0, points: [{ t: now - 30 * 60, v: 0 }] };
    const out = html("http://nd:19999", [{ host: "a", node_id: 1, node_name: "pi5-core", cpu: old, memory: old, net_in: old, net_out: old }]);
    expect(out).not.toContain("0.0 kbit/s");
    expect(out).toContain("no current reading from 1 machine");
    expect(out).toMatch(/Network in[\s\S]*?text-slate-400[^>]*>–/);
  });
});
