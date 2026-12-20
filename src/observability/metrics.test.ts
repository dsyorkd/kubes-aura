import { describe, expect, it } from "vitest";
import type { HostMetrics, MetricSeries } from "@/api/types";
import { fleetAverage, fleetTotal, fmtPercent, fmtRate, loadTone } from "./metrics";

const series = (latest: number): MetricSeries => ({ latest, points: [{ t: 1, v: latest }] });
const host = (cpu?: number, down?: number): HostMetrics => ({
  host: "h", cpu: cpu === undefined ? undefined : series(cpu), net_in: down === undefined ? undefined : series(down),
});

describe("metrics", () => {
  it("formats rates and percentages", () => {
    expect(fmtRate(3.456)).toBe("3.5 kbit/s");
    expect(fmtRate(420)).toBe("420 kbit/s");
    expect(fmtRate(2500)).toBe("2.5 Mbit/s");
    expect(fmtPercent(4.04)).toBe("4.0%");
    expect(fmtPercent(42.4)).toBe("42%");
  });
  it("tones load", () => {
    expect([10, 70, 95].map(loadTone)).toEqual(["ok", "busy", "hot"]);
  });
  it("averages only hosts that report", () => {
    expect(fleetAverage([host(20), host(40), host()], (h) => h.cpu)).toBe(30);
    expect(fleetAverage([host()], (h) => h.cpu)).toBeUndefined();
  });
  it("totals what is reported", () => {
    expect(fleetTotal([host(1, 10), host(1, 5), host(1)], (h) => h.net_in)).toBe(15);
  });
});
