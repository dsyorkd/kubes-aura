import { useState } from "react";
import { Link } from "react-router-dom";
import type { PiNode } from "@/api/types";
import { useAuth } from "@/auth/AuthContext";
import { useClusters, useFleetUsage, useMetrics, useNodes } from "@/api/hooks";
import { TerminalHero } from "@/components/TerminalHero";
import { Sparkline } from "@/components/Sparkline";
import { ago, useFleetHistory } from "@/observability/history";
import { TOOLS, loadSaved } from "@/observability/integrations";
import { Card, ErrorState, LinkButton, Loading, NodeStatusBadge, fmtBytes } from "@/components/ui";
import { justStarting, needsAttention, statusCounts } from "@/lib/fleetState";
import { Donut, Gauge, RangePicker, StatCard, levelTone, percentOf } from "@/components/display";
import { FLEET_RANGES, ageWords, staleAge, trendOf } from "@/observability/nodeHistory";


export default function Dashboard() {
  const { can } = useAuth();
  const nodes = useNodes();
  const clusters = useClusters();
  const metrics = useMetrics();
  const history = useFleetHistory(nodes.data?.nodes, nodes.dataUpdatedAt);
  const [range, setRange] = useState<number>(FLEET_RANGES[1].seconds);
  const usage = useFleetUsage(range);

  if (nodes.isLoading || clusters.isLoading) return <Loading />;
  if (nodes.error || clusters.error) return <ErrorState error={nodes.error ?? clusters.error} />;

  const list = nodes.data?.nodes ?? [];
  const ready = list.filter((n) => n.status === "ready").length;
  const attention = needsAttention(list).filter((n) => n.status !== "provisioning"); // starting nodes are not faults
  const counts = statusCounts(list);
  const uptime = metrics.data ? `${Math.floor(metrics.data.uptime_seconds / 3600)}h` : "–";

  if (list.length === 0 && (clusters.data?.clusters ?? []).length === 0) {
    return (
      <div className="space-y-6">
        <h1 className="aurora-text text-3xl font-bold">Welcome to Pi Controller</h1>
        <Card>
          <p className="font-medium">Nothing here yet, and that's fine.</p>
          <p className="mt-1 text-sm dark:text-slate-400">
            A short guide takes you from a node in a drawer to a running Kubernetes cluster and a blinking LED, in about ten minutes.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <LinkButton to="/projects/kubernetes">Start the guide</LinkButton>
            {can("admin") && <LinkButton to="/discovery" variant="outline">Nodes on another network?</LinkButton>}
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="font-mono text-xs uppercase tracking-[0.25em] text-cyan-300/80">mission control</div>
        <h1 className="aurora-text text-3xl font-bold">Your fleet</h1>
      </div>
      {justStarting(list, clusters.data?.total ?? 0) && (
        <Card title="Welcome to Pi Controller">
          <p className="text-sm dark:text-slate-300">
            This machine is already your first node. Add another with <Link className="underline" to="/nodes/add">Add a node</Link>, or start with a project: each one walks you through it, from a first Kubernetes cluster to blinking an LED.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <LinkButton to="/projects">Start your first project</LinkButton>
            {can("admin") && <LinkButton to="/nodes/add" variant="outline">Add a node</LinkButton>}
            {can("admin") && <LinkButton to="/discovery" variant="outline">Nodes on another network?</LinkButton>}
          </div>
        </Card>
      )}
      <TerminalHero nodes={list} clusters={clusters.data?.total ?? 0} />
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Nodes" value={nodes.data?.total ?? 0} />
        <StatCard label="Ready" value={`${ready}/${list.length}`} tone={counts.attention > 0 ? "warn" : "ok"}
          hint={counts.attention > 0 ? `${counts.attention} need a look` : counts.starting > 0 ? `${counts.starting} starting` : "all healthy"} />
        <StatCard label="Clusters" value={clusters.data?.total ?? 0} />
        <StatCard label="Controller uptime" value={uptime} />
        <UsageCard label="Fleet CPU" points={usage.data?.series.cpu} nodes={usage.data?.series.nodes} range={range} loading={usage.isLoading} unavailable={!!usage.error} />
        <UsageCard label="Fleet memory" points={usage.data?.series.memory} nodes={usage.data?.series.nodes} range={range} loading={usage.isLoading} unavailable={!!usage.error} />
      </div>
      {!usage.error && (
        <div className="-mt-3 flex flex-wrap items-center justify-end gap-2 text-xs text-slate-400">
          <span>CPU and memory trend, averaged over your nodes</span>
          <RangePicker value={range} options={FLEET_RANGES} onChange={setRange} label="Fleet usage range" />
        </div>
      )}
      <Card title="Fleet health" action={<Link className="text-xs hover:underline dark:text-indigo-400" to="/observe">Observe more</Link>}>
        <FleetDonut nodes={list} />
        <div className="dark:text-indigo-400"><Sparkline values={history.map((h) => h.ready)} label="Ready nodes since you opened this page" /></div>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((n) => (
            <li key={n.id}>
              <Link to={`/nodes/${n.id}`} className="flex items-center justify-between rounded-md border px-3 py-2 text-sm dark:border-slate-800 dark:hover:bg-slate-800">
                <span className="font-medium">{n.name}</span>
                <span className="flex items-center gap-2 text-xs text-slate-500">{ago(n.last_seen)}<NodeStatusBadge status={n.status} /></span>
              </Link>
            </li>
          ))}
        </ul>
      </Card>
      <ConnectedTools />
      <div className="grid gap-6 md:grid-cols-2">
        <Card title="Needs attention">
          {attention.length === 0 ? <p className="text-sm text-slate-500">All nodes healthy.</p> : (
            <ul className="space-y-2">
              {attention.map((n) => (
                <li key={n.id} className="flex items-center justify-between text-sm">
                  <Link className="font-medium hover:underline" to={`/nodes/${n.id}`}>{n.name}</Link>
                  <NodeStatusBadge status={n.status} />
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Controller">
          {metrics.data ? (
            <dl className="grid grid-cols-2 gap-4 text-sm">
              <div className="col-span-2 flex flex-wrap items-center gap-4">
                <Gauge label="Memory in use" tone="info" value={percentOf(metrics.data.memory_alloc, metrics.data.memory_sys)} text={fmtBytes(metrics.data.memory_alloc)} />
                <span className="text-xs text-slate-500">of {fmtBytes(metrics.data.memory_sys)} the controller has taken from the system</span>
              </div>
              <div><dt className="text-slate-500">Goroutines</dt><dd>{metrics.data.goroutines_count}</dd></div>
            </dl>
          ) : <p className="text-sm text-slate-500">Metrics unavailable.</p>}
        </Card>
      </div>
    </div>
  );
}

/** Shortcuts to the observability tools the user has connected, or a nudge to connect one. */
function ConnectedTools() {
  const saved = loadSaved();
  const connected = TOOLS.filter((t) => saved[t.id]);
  return (
    <Card title="Your tools">
      {connected.length === 0 ? (
        <p className="text-sm text-slate-500">
          Graphs, logs and alerts live in other tools. <Link className="underline" to="/observe">Connect Grafana or Prometheus</Link> to open them from here.
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {connected.map((t) => (
            <a key={t.id} href={saved[t.id]! + t.path} target="_blank" rel="noopener noreferrer"
              className="rounded-md border px-3 py-1.5 text-sm dark:border-slate-700 dark:hover:bg-slate-800">{t.name}</a>
          ))}
        </div>
      )}
    </Card>
  );
}

/** Nodes by state as a ring, so a glance shows how many are working, starting or need a look. */
function FleetDonut({ nodes }: { nodes: PiNode[] }) {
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
