import type { MetricPoint, MetricSeries, NodeHistory } from "@/api/types";

export const HISTORY_RANGES = [
  { label: "10 min", seconds: 600 },
  { label: "1 hour", seconds: 3600 },
  { label: "6 hours", seconds: 21600 },
  { label: "24 hours", seconds: 86400 },
] as const;

/** A history series as the chart components take it, or undefined when there are no points. */
export function asSeries(points: MetricPoint[] | undefined, scale = 1): MetricSeries | undefined {
  if (!points || points.length === 0) return undefined;
  const scaled = points.map((p) => ({ t: p.t, v: p.v * scale }));
  return { latest: scaled[scaled.length - 1].v, points: scaled };
}

/** Bytes per second as the kilobits per second the rate formatter takes. */
export const bytesToKbit = 8 / 1000;

const clock = (d: Date) => d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** Which agent states mean the controller is not getting readings, and what to tell the person. */
export function agentProblem(state: string | undefined, seenAt?: string, now = new Date()): string {
  if (state !== "unreachable" && state !== "rejected") return "";
  const seen = seenAt ? new Date(seenAt) : undefined;
  const last = seen && !Number.isNaN(seen.getTime())
    ? ` It last answered at ${clock(seen)}${seen.toDateString() === now.toDateString() ? "" : ` on ${seen.toLocaleDateString()}`}.`
    : " It has not answered since the controller started.";
  return state === "rejected"
    ? "The node's agent answered but refused the controller, so no new readings are coming in. Check that the agent's token matches this node." + last
    : "The controller can't reach this node's agent, so no new readings are coming in. Check that the node is on and that the controller can open its agent port." + last;
}

/**
 * Says how far back the history goes, so a chart after a restart does not look broken.
 * The controller keeps about a day in memory and starts again when it restarts.
 */
export function historyNote(h: NodeHistory | undefined, now = new Date(), problem = ""): string {
  if (!h) return "";
  const since = new Date(h.since);
  if (Number.isNaN(since.getTime())) return "";
  const first = Object.values(h.series).flat().reduce<number | undefined>((m, p) => (p && (m === undefined || p.t < m) ? p.t : m), undefined);
  if (first === undefined && problem) return problem;
  if (first === undefined) return "Collecting: the first points appear within a couple of minutes.";
  const mins = Math.max(0, Math.round((now.getTime() - since.getTime()) / 60000));
  const age = mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)} h ${mins % 60} min`;
  const note = `History since ${clock(since)} (${age}). It is kept in memory, so a controller restart starts it again.`;
  return problem ? `${problem} ${note}` : note;
}

/** The fleet's usage ranges: the same four steps as a node's history. */
export const FLEET_RANGES = HISTORY_RANGES;

/**
 * How a series moved: the latest reading, and the change in percentage points from the start of the window.
 * The ends are averaged over up to three points so one noisy minute does not flip the arrow. Needs at least four points.
 * `nodes` says how many nodes each point averages; when that changed inside the window a node joined or left,
 * the step is not a change in load, and `change` is left out.
 */
export function trendOf(points: MetricPoint[] | undefined, nodes?: MetricPoint[]): { latest: number; change?: number; setChanged: boolean } | undefined {
  if (!points || points.length < 4) return undefined;
  const counts = nodes?.map((p) => p.v) ?? [];
  const setChanged = counts.length > 0 && Math.min(...counts) !== Math.max(...counts);
  const latest = points[points.length - 1].v;
  if (setChanged) return { latest, setChanged };
  const mean = (p: MetricPoint[]) => p.reduce((a, b) => a + b.v, 0) / p.length;
  const n = Math.min(3, Math.floor(points.length / 2));
  return { latest, change: Math.round(mean(points.slice(-n)) - mean(points.slice(0, n))), setChanged };
}

/** A reading older than this is no longer "now". The controller samples once a minute, so five minutes means several were missed. */
export const STALE_AFTER_SECONDS = 300;

/** How many seconds old the newest point is, or undefined when there are none. `nowMs` is a Date.now() value. */
export function readingAge(points: MetricPoint[] | undefined, nowMs = Date.now()): number | undefined {
  if (!points || points.length === 0) return undefined;
  return Math.max(0, Math.round(nowMs / 1000 - points[points.length - 1].t));
}

/** "4 min", "2 h 5 min" or "3 d": how long ago, for a sentence. */
export function ageWords(seconds: number): string {
  const m = Math.round(seconds / 60);
  if (m < 60) return `${Math.max(1, m)} min`;
  if (m < 1440) return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
  return `${Math.floor(m / 1440)} d`;
}

/**
 * Says whether the newest point can be shown as the current reading. It cannot when the agent is unreachable or
 * rejected, or when the point is more than a few minutes old. Returns the age in seconds when it is stale.
 */
export function staleAge(points: MetricPoint[] | undefined, problem: boolean, nowMs = Date.now()): number | undefined {
  const age = readingAge(points, nowMs);
  if (age === undefined) return undefined;
  return problem || age > STALE_AFTER_SECONDS ? age : undefined;
}
