import { useNodeHistory } from "@/api/hooks";
import type { MetricPoint, NodeHistory } from "@/api/types";
import { Sparkline } from "@/components/Sparkline";
import { ProgressBar, StatCard, levelTone, type Tone } from "@/components/display";
import { agentProblem, ageWords, staleAge, trendOf } from "@/observability/nodeHistory";

/** The range the KPI row reads. It is the node page's default history range, so both share one request. */
export const KPI_SECONDS = 3600;

/** Readings above these are warm / hot for a Raspberry Pi (it slows itself down from 80 °C). */
const tempTone = (c: number): Tone => (c >= 80 ? "bad" : c >= 65 ? "warn" : "ok");

export interface Kpi { latest: number; change?: number; points: MetricPoint[] }

/** The latest reading and one hour's movement of each series the row shows. A series with no points is left out. */
export function kpisFrom(h: NodeHistory | undefined): Partial<Record<"cpu" | "memory" | "disk" | "temp", Kpi>> {
  const out: Partial<Record<"cpu" | "memory" | "disk" | "temp", Kpi>> = {};
  for (const k of ["cpu", "memory", "disk", "temp"] as const) {
    const points = h?.series[k];
    if (!points || points.length === 0) continue;
    out[k] = { latest: points[points.length - 1].v, change: trendOf(points)?.change, points };
  }
  return out;
}

/**
 * CPU, memory, disk and temperature of one node as four cards, from the controller's own history.
 * Viewers are sent CPU and memory only, so their row has two cards.
 */
export default function NodeKpis({ nodeId, canSeeAll, agentState, agentSeenAt, now = Date.now() }: { nodeId: number; canSeeAll: boolean; agentState?: string; agentSeenAt?: string; now?: number }) {
  const q = useNodeHistory(nodeId, KPI_SECONDS, true);
  const problem = agentProblem(agentState, agentSeenAt);
  const k = kpisFrom(q.data);
  if (q.error) return null; // an older controller without history: the details below still say everything they did
  const quiet = (label: string) => <StatCard key={label} label={label} value="–" tone="muted" hint={q.isLoading ? "Loading" : problem ? "Not reachable" : "Collecting readings"} />;
  // A reading counts as current only while the agent answers and the newest point is recent; otherwise say how old it is.
  const old = (label: string, v: Kpi | undefined, fmt: (n: number) => string) => {
    const age = v && staleAge(v.points, !!problem, now);
    return age === undefined || !v ? undefined : <StatCard key={label} label={label} value="–" tone="muted" hint={`No new readings. Last was ${fmt(v.latest)}, ${ageWords(age)} ago`} />;
  };
  const whole = (n: number) => `${Math.round(n)}%`;
  const pct = (label: string, v: Kpi | undefined) => old(label, v, whole) ?? (v ? (
    <StatCard key={label} label={label} value={`${Math.round(v.latest)}%`} tone={levelTone(v.latest)} change={v.change} changeUnit=" pts" goodWhen="down" hint="vs an hour ago">
      <div className="text-cyan-300"><Sparkline values={v.points.map((p) => p.v)} label={`${label} over the last hour`} className="h-8 w-full" /></div>
    </StatCard>
  ) : quiet(label));
  return (
    <section aria-label="Current readings" className="space-y-2">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {pct("CPU", k.cpu)}
        {pct("Memory", k.memory)}
        {canSeeAll && (old("Disk", k.disk, whole) ?? (k.disk ? (
          <StatCard label="Disk" value={`${Math.round(k.disk.latest)}%`} tone={levelTone(k.disk.latest, 80, 95)} hint="root filesystem">
            <ProgressBar value={k.disk.latest} label="Root filesystem used" tone={levelTone(k.disk.latest, 80, 95)} />
          </StatCard>
        ) : quiet("Disk")))}
        {canSeeAll && (old("Temperature", k.temp, (n) => `${n.toFixed(1)} °C`) ?? (k.temp ? (
          <StatCard label="Temperature" value={`${k.temp.latest.toFixed(1)} °C`} tone={tempTone(k.temp.latest)}
            hint={k.temp.latest >= 80 ? "hot: the node will slow itself down" : k.temp.latest >= 65 ? "warm" : "normal"}>
            <ProgressBar value={k.temp.latest} total={100} label="Temperature against 100 °C" tone={tempTone(k.temp.latest)} />
          </StatCard>
        ) : quiet("Temperature")))}
      </div>
    </section>
  );
}
