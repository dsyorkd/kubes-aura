import { describe, expect, it } from "vitest";
import type { HostMetrics, MetricSeries } from "@/api/types";
import { acrossWords, countedHosts, fleetAverage, fleetTotal, fmtPercent, fmtRate, loadTone } from "./metrics";

const NOW = Date.parse("2027-01-02T12:00:00Z");
// A point this many seconds before NOW; the default is a minute ago, so it counts as current.
const series = (latest: number, ageSeconds = 60): MetricSeries => ({ latest, points: [{ t: NOW / 1000 - ageSeconds, v: latest }] });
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
    expect(fleetAverage([host(20), host(40), host()], (h) => h.cpu, NOW)).toBe(30);
    expect(fleetAverage([host()], (h) => h.cpu, NOW)).toBeUndefined();
  });
  it("totals what is reported", () => {
    expect(fleetTotal([host(1, 10), host(1, 5), host(1)], (h) => h.net_in, NOW)).toBe(15);
  });

  it("leaves a machine whose newest point is old out of the average and the count", () => {
    const hosts: HostMetrics[] = [{ host: "a", cpu: series(20) }, { host: "b", cpu: series(40) }, { host: "c", cpu: series(95, 30 * 60) }];
    expect(fleetAverage(hosts, (h) => h.cpu, NOW)).toBe(30); // not (20 + 40 + 95) / 3
    expect(countedHosts(hosts, (h) => h.cpu, NOW)).toBe(2);
    expect(acrossWords(2, 3)).toBe("across 2 of 3 machines");
    expect(acrossWords(3, 3)).toBe("across 3 machines");
    expect(acrossWords(1, 1)).toBe("across 1 machine");
  });

  it("leaves an unreachable machine out even if it still has points", () => {
    const hosts: HostMetrics[] = [{ host: "a", cpu: series(20) }, { host: "b", cpu: series(90), error: "connection refused" }];
    expect(fleetAverage(hosts, (h) => h.cpu, NOW)).toBe(20);
    expect(countedHosts(hosts, (h) => h.cpu, NOW)).toBe(1);
    expect(fleetTotal(hosts, (h) => h.cpu, NOW)).toBe(20);
  });

  it("says there is no reading, not zero, when no machine reports", () => {
    const stale: HostMetrics[] = [{ host: "a", net_in: series(500, 20 * 60) }, { host: "b" }];
    expect(fleetTotal(stale, (h) => h.net_in, NOW)).toBeUndefined();
    expect(fleetTotal([], (h) => h.net_in, NOW)).toBeUndefined();
    expect(countedHosts(stale, (h) => h.net_in, NOW)).toBe(0);
    expect(acrossWords(0, 2)).toBe("no current reading from 2 machines");
  });
});
