import type { PiNode } from "@/api/types";
import { useFleetUsage } from "@/api/hooks";
import { Sparkline } from "@/components/Sparkline";
import { Donut, RangePicker, StatCard, levelTone } from "@/components/display";
import { statusCounts } from "@/lib/fleetState";
import { FLEET_RANGES, ageWords, staleAge, trendOf } from "./nodeHistory";

/** The fleet pieces the dashboard and the Observe page share: the state ring and the fleet CPU and memory cards with their range. */

/** Nodes by state as a ring, so a glance shows how many are working, starting or need a look. */
export function FleetDonut({ nodes }: { nodes: PiNode[] }) {
  const c = statusCounts(nodes);
  return (
    <div className="mb-4">
      <Donut label="Nodes by state" centre={`${c.ready}/${nodes.length}`} slices={[
        { label: "ready", value: c.ready, tone: "ok" },
        { label: "starting", value: c.starting, tone: "info" },
        { label: "available", value: c.available, tone: "muted" },
        { label: "need a look", value: c.attention, tone: "bad" },
      ]} />
    </div>
  );
}

/** The fleet-average CPU or memory as a stat card: the latest reading, how it moved over the range, and a small chart. */
export function UsageCard({ label, points, nodes, range, loading, unavailable }: {
  label: string; points: { t: number; v: number }[] | undefined; nodes: { t: number; v: number }[] | undefined; range: number; loading: boolean; unavailable: boolean;
}) {
  if (unavailable) return null; // an older controller has no fleet history: leave the card out rather than show a blank
  const trend = trendOf(points, nodes);
  const age = staleAge(points, false);
  const rangeLabel = FLEET_RANGES.find((r) => r.seconds === range)?.label ?? "";
  if (!trend) {
    return <StatCard label={label} value="–" tone="muted" hint={loading ? "Loading" : "Collecting: a few minutes of readings are needed"} />;
  }
  if (age !== undefined) {
    return <StatCard label={label} value="–" tone="muted" hint={`No new readings. Last was ${Math.round(trend.latest)}%, ${ageWords(age)} ago`} />;
  }
  return (
    <StatCard label={label} value={`${Math.round(trend.latest)}%`} tone={levelTone(trend.latest)} change={trend.change} changeUnit=" pts" goodWhen="down"
      hint={trend.setChanged ? "Nodes joined or left, so no trend" : `vs ${rangeLabel} ago`}>
      <div className="text-cyan-300"><Sparkline values={points!.map((p) => p.v)} label={`${label} over ${rangeLabel}`} className="h-8 w-full" /></div>
    </StatCard>
  );
}

type Usage = ReturnType<typeof useFleetUsage>;

/** Fleet CPU and fleet memory as two stat cards, from the controller's own history. */
export function FleetUsageCards({ usage, range }: { usage: Usage; range: number }) {
  return (
    <>
      <UsageCard label="Fleet CPU" points={usage.data?.series.cpu} nodes={usage.data?.series.nodes} range={range} loading={usage.isLoading} unavailable={!!usage.error} />
      <UsageCard label="Fleet memory" points={usage.data?.series.memory} nodes={usage.data?.series.nodes} range={range} loading={usage.isLoading} unavailable={!!usage.error} />
    </>
  );
}

/** The line under the cards that says what they average and lets the range be changed. Left out when the controller has no fleet history. */
export function FleetRangeBar({ usage, range, onChange }: { usage: Usage; range: number; onChange: (seconds: number) => void }) {
  if (usage.error) return null;
  return (
    <div className="-mt-3 flex flex-wrap items-center justify-end gap-2 text-xs text-slate-400">
      <span>CPU and memory trend, averaged over your nodes</span>
      <RangePicker value={range} options={FLEET_RANGES} onChange={onChange} label="Fleet usage range" />
    </div>
  );
}
