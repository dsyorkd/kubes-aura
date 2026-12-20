import type { HostMetrics, MetricSeries } from "@/api/types";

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

/** Fleet-wide average of the newest value of a series across hosts that report it. */
export function fleetAverage(hosts: HostMetrics[], pick: (h: HostMetrics) => MetricSeries | undefined): number | undefined {
  return average(hosts.flatMap((h) => { const s = pick(h); return s ? [s.latest] : []; }));
}

/** Sum of the newest value of a series across hosts, for totals such as network. */
export function fleetTotal(hosts: HostMetrics[], pick: (h: HostMetrics) => MetricSeries | undefined): number {
  return hosts.reduce((sum, h) => sum + (pick(h)?.latest ?? 0), 0);
}
