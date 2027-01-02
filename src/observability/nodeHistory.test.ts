import { describe, expect, it } from "vitest";
import type { NodeHistory } from "@/api/types";
import { agentProblem, asSeries, bytesToKbit, historyNote, trendOf } from "./nodeHistory";

const h = (series: NodeHistory["series"], since = "2026-12-30T07:00:00Z"): NodeHistory => ({ since, interval_seconds: 60, series });

describe("node history", () => {
  it("turns points into a chart series, scaled, and says nothing for no points", () => {
    expect(asSeries(undefined)).toBeUndefined();
    expect(asSeries([])).toBeUndefined();
    const s = asSeries([{ t: 1, v: 125 }, { t: 2, v: 250 }], bytesToKbit);
    expect(s?.latest).toBe(2);
    expect(s?.points[0].v).toBe(1);
  });
  it("says how far back history goes", () => {
    const now = new Date("2026-12-30T08:30:00Z");
    expect(historyNote(h({ cpu: [{ t: 1, v: 5 }] }), now)).toMatch(/History since .*\(1 h 30 min\)\. It is kept in memory/);
    expect(historyNote(h({ cpu: [{ t: 1, v: 5 }] }, "2026-12-30T08:25:00Z"), now)).toContain("(5 min)");
  });
  it("tells a fresh start to wait instead of showing an empty chart", () => {
    expect(historyNote(h({}))).toContain("Collecting");
    expect(historyNote(undefined)).toBe("");
    expect(historyNote(h({}, "not a date"))).toBe("");
  });
});

describe("trendOf", () => {
  const pts = (...v: number[]) => v.map((x, i) => ({ t: i, v: x }));
  it("needs a few points before it claims a trend", () => {
    expect(trendOf(undefined)).toBeUndefined();
    expect(trendOf(pts(10, 20, 30))).toBeUndefined();
  });
  it("compares the ends of the window in percentage points", () => {
    expect(trendOf(pts(10, 10, 10, 30, 30, 30))).toEqual({ latest: 30, change: 20, setChanged: false });
    expect(trendOf(pts(50, 50, 40, 40))).toEqual({ latest: 40, change: -10, setChanged: false });
  });
  it("is steady when one noisy minute is the only difference", () => {
    expect(trendOf(pts(20, 20, 20, 20, 20, 20, 21, 20, 20, 20, 20, 20))?.change).toBe(0);
  });
});

describe("trendOf when nodes join or leave", () => {
  const pts = (...v: number[]) => v.map((x, i) => ({ t: i, v: x }));
  it("shows no change when the number of nodes averaged moved inside the window", () => {
    const t = trendOf(pts(10, 10, 10, 30, 30, 30), pts(2, 2, 2, 3, 3, 3));
    expect(t).toEqual({ latest: 30, setChanged: true });
  });
  it("still shows the change when the same nodes reported throughout", () => {
    expect(trendOf(pts(10, 10, 10, 30, 30, 30), pts(3, 3, 3, 3, 3, 3))?.change).toBe(20);
  });
  it("catches a node that came and went inside the range through the averaged count", () => {
    expect(trendOf(pts(10, 10, 10, 10), pts(3, 2.5, 3, 3))?.setChanged).toBe(true);
  });
});

describe("agentProblem", () => {
  const now = new Date("2026-12-30T10:00:00Z");
  it("says nothing while the agent answers or is being upgraded", () => {
    expect(agentProblem("healthy", undefined, now)).toBe("");
    expect(agentProblem("upgrading", undefined, now)).toBe("");
    expect(agentProblem(undefined, undefined, now)).toBe("");
  });
  it("names an unreachable or refusing agent and when it last answered", () => {
    expect(agentProblem("unreachable", undefined, now)).toMatch(/can't reach this node's agent.*not answered since the controller started/);
    expect(agentProblem("unreachable", "2026-12-30T09:00:00Z", now)).toContain("last answered at");
    expect(agentProblem("rejected", undefined, now)).toContain("refused the controller");
  });
  it("replaces the Collecting line, and sits before the history note when there are points", () => {
    const p = agentProblem("unreachable", undefined, now);
    expect(historyNote({ since: "2026-12-30T08:00:00Z", interval_seconds: 60, series: {} } as never, now, p)).not.toContain("Collecting");
    expect(historyNote({ since: "2026-12-30T08:00:00Z", interval_seconds: 60, series: { cpu: [{ t: 1, v: 5 }] } } as never, now, p)).toMatch(/^The controller can't reach.*History since/);
  });
});
