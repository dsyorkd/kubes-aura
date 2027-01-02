import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { NodeHistory } from "@/api/types";
import NodeKpis, { KPI_SECONDS, kpisFrom } from "./NodeKpis";

const pts = (...v: number[]) => v.map((x, i) => ({ t: 1000 + i * 60, v: x }));
const history = (series: NodeHistory["series"]): NodeHistory => ({ since: "2026-12-30T07:00:00Z", interval_seconds: 60, series });

const render = (h: NodeHistory | undefined, props: { canSeeAll?: boolean; agentState?: string } = {}) => {
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  if (h) qc.setQueryData(["nodes", 7, "history", KPI_SECONDS], h);
  return renderToString(<QueryClientProvider client={qc}><NodeKpis nodeId={7} canSeeAll={props.canSeeAll ?? true} agentState={props.agentState} /></QueryClientProvider>).replace(/<!-- -->/g, "");
};

describe("kpisFrom", () => {
  it("takes the latest reading and the movement, and leaves out a series with no points", () => {
    const k = kpisFrom(history({ cpu: pts(10, 10, 10, 30, 30, 30), memory: [] }));
    expect(k.cpu).toMatchObject({ latest: 30, change: 20 });
    expect(k.memory).toBeUndefined();
    expect(kpisFrom(undefined)).toEqual({});
  });
});

describe("NodeKpis", () => {
  const full = history({ cpu: pts(20, 20, 20, 40, 40, 40), memory: pts(50, 50, 50, 45, 45, 45), disk: pts(60, 60, 60, 97, 97, 97), temp: pts(50, 50, 50, 82, 82, 82) });

  it("shows CPU, memory, disk and temperature with their values", () => {
    const out = render(full);
    expect(out).toContain("CPU");
    expect(out).toContain("40%");
    expect(out).toContain("45%");
    expect(out).toContain("97%");
    expect(out).toContain("82.0 °C");
  });

  it("colours by how bad it is and says what a hot node does", () => {
    const out = render(full);
    expect(out).toContain("hot: the node will slow itself down");
    expect(out).toMatch(/Disk[\s\S]*text-rose-300[^>]*>97%/); // 97% of a disk is past the red line
    expect(render(history({ cpu: pts(10, 10, 10, 10), temp: pts(50, 50, 50, 50) }))).toContain("normal");
  });

  it("shows a trend arrow in points for CPU", () => {
    expect(render(full)).toMatch(/up 20 points/);
  });

  it("gives a viewer only CPU and memory, as that is all the controller sends them", () => {
    const out = render(history({ cpu: pts(20, 20, 20, 40), memory: pts(50, 50, 50, 50) }), { canSeeAll: false });
    expect(out).toContain("CPU");
    expect(out).toContain("Memory");
    expect(out).not.toContain("Disk");
    expect(out).not.toContain("Temperature");
  });

  it("says what is going on when there is no reading yet, and when the node can't be reached", () => {
    expect(render(history({}))).toContain("Collecting readings");
    expect(render(history({}), { agentState: "unreachable" })).toContain("Not reachable");
  });
});
