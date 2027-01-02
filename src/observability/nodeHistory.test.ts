import { describe, expect, it } from "vitest";
import type { NodeHistory } from "@/api/types";
import { agentProblem, asSeries, bytesToKbit, historyNote } from "./nodeHistory";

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
