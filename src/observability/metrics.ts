import type { HostMetrics, MetricSeries } from "@/api/types";
import { staleAge } from "./nodeHistory";

export const RANGES = [
  { label: "10 min", seconds: 600 },
  { label: "1 hour", seconds: 3600 },
  { label: "6 hours", seconds: 21600 },
] as const;

/** Kilobits per second as a friendly rate. */
export function fmtRate(kbps: number): string {
  if (kbps >= 1000) return `${(kbps / 1000).toFixed(1)} Mbit/s`;
  return `${kbps.toFixed(kbps < 10 ? 1 : 0)} kbit/s`;
}

export const fmtPercent = (v: number) => `${v.toFixed(v < 10 ? 1 : 0)}%`;

/** Colour a load figure: calm, busy, hot. */
export function loadTone(percent: number): "ok" | "busy" | "hot" {
  if (percent >= 90) return "hot";
  if (percent >= 70) return "busy";
  return "ok";
}

const average = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : undefined);

/**
 * The host's series when it can be counted as a current reading: it exists, the host has no error, and its newest point is at
 * most five minutes old (the same rule as the node and fleet cards). Otherwise undefined, so it is left out of every total.
 */
export function currentSeries(h: HostMetrics, pick: (h: HostMetrics) => MetricSeries | undefined, nowMs = Date.now()): MetricSeries | undefined {
  const s = pick(h);
  if (!s) return undefined;
  return staleAge(s.points, !!h.error, nowMs) === undefined ? s : undefined;
}

/** How many hosts have a current reading of a series. */
export function countedHosts(hosts: HostMetrics[], pick: (h: HostMetrics) => MetricSeries | undefined, nowMs = Date.now()): number {
  return hosts.filter((h) => currentSeries(h, pick, nowMs)).length;
}

/** Fleet-wide average of the newest value of a series across hosts with a current reading. Undefined when none has one. */
export function fleetAverage(hosts: HostMetrics[], pick: (h: HostMetrics) => MetricSeries | undefined, nowMs = Date.now()): number | undefined {
  return average(hosts.flatMap((h) => { const s = currentSeries(h, pick, nowMs); return s ? [s.latest] : []; }));
}

/** Sum of the newest value of a series across hosts with a current reading, for totals such as network. Undefined when none has one, which is not the same as a quiet network. */
export function fleetTotal(hosts: HostMetrics[], pick: (h: HostMetrics) => MetricSeries | undefined, nowMs = Date.now()): number | undefined {
  const values = hosts.flatMap((h) => { const s = currentSeries(h, pick, nowMs); return s ? [s.latest] : []; });
  return values.length ? values.reduce((a, b) => a + b, 0) : undefined;
}

/** "across 3 machines", or "across 2 of 3 machines" when some have no current reading. */
export function acrossWords(counted: number, total: number): string {
  const plural = total === 1 ? "machine" : "machines";
  if (counted === 0) return `no current reading from ${total} ${plural}`;
  return counted === total ? `across ${total} ${plural}` : `across ${counted} of ${total} ${plural}`;
}
