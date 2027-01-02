import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Activity } from "lucide-react";
import { useFleetMetrics, useMetricSources, useNodeHistory, useSetMetricSources } from "@/api/hooks";
import type { HostMetrics, MetricSeries } from "@/api/types";
import { useAuth } from "@/auth/AuthContext";
import { AreaChart } from "@/components/AreaChart";
import { Button, Card, ErrorState, Loading, inputClass } from "@/components/ui";
import { RangePicker, StatCard, type Tone } from "@/components/display";
import { cleanUrl, forget, loadSaved } from "./integrations";
import { HISTORY_RANGES, agentProblem, ageWords, asSeries, bytesToKbit, historyNote, staleAge } from "./nodeHistory";
import { RANGES, acrossWords, countedHosts, fleetAverage, fleetTotal, fmtPercent, fmtRate, loadTone } from "./metrics";

const TONES = { ok: "text-emerald-400", busy: "text-amber-300", hot: "text-rose-400" };
const STAT_TONE: Record<"ok" | "busy" | "hot", Tone> = { ok: "ok", busy: "warn", hot: "bad" };

/** Live CPU, memory and network for every machine, drawn here from the controller's own metrics feed. */
export default function LiveMetrics() {
  const { can } = useAuth();
  const sources = useMetricSources();
  const save = useSetMetricSources();
  const [seconds, setSeconds] = useState<number>(RANGES[0].seconds);
  const url = sources.data?.netdata_url ?? "";
  const metrics = useFleetMetrics(seconds, !!url);

  // Netdata addresses saved in this browser by an earlier version move to the controller once.
  const { mutate } = save;
  useEffect(() => {
    if (!sources.isSuccess || url || !can("admin")) return;
    const old = loadSaved().netdata;
    if (old) mutate({ netdata_url: old }, { onSuccess: () => forget("netdata") }); // once moved, so clearing the source stays cleared
  }, [sources.isSuccess, url, can, mutate]);

  if (sources.isLoading) return <Loading />;
  if (sources.error) return <ErrorState error={sources.error} />;
  if (!url) return <Connect canEdit={can("admin")} onSave={(u) => save.mutateAsync({ netdata_url: u })} />;

  const hosts = metrics.data?.hosts ?? [];
  const cpu = fleetAverage(hosts, (h) => h.cpu);
  const mem = fleetAverage(hosts, (h) => h.memory);
  const down = fleetTotal(hosts, (h) => h.net_in);
  const up = fleetTotal(hosts, (h) => h.net_out);
  const across = (pick: (h: HostMetrics) => MetricSeries | undefined) => acrossWords(countedHosts(hosts, pick), hosts.length);

  return (
    <Card
      title="Live metrics"
      action={
        <RangePicker value={seconds} options={RANGES} onChange={setSeconds} label="Time range" />
      }
    >
      {metrics.isLoading && <Loading />}
      {metrics.error && (
        <p role="alert" className="text-sm text-rose-300">
          Can't read metrics from {url}. {metrics.error instanceof Error ? metrics.error.message : ""}
        </p>
      )}
      {metrics.data && hosts.length === 0 && <p className="text-sm text-slate-400">{url} answered but reported no machines yet.</p>}
      {hosts.length > 0 && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label="Average CPU" value={cpu === undefined ? "–" : fmtPercent(cpu)} tone={cpu === undefined ? "muted" : STAT_TONE[loadTone(cpu)]} hint={across((h) => h.cpu)} />
            <StatCard label="Average memory" value={mem === undefined ? "–" : fmtPercent(mem)} tone={mem === undefined ? "muted" : STAT_TONE[loadTone(mem)]} hint={across((h) => h.memory)} />
            <StatCard compact label="Network in" value={down === undefined ? "–" : fmtRate(down)} tone={down === undefined ? "muted" : "info"} hint={across((h) => h.net_in)} />
            <StatCard compact label="Network out" value={up === undefined ? "–" : fmtRate(up)} tone={up === undefined ? "muted" : "info"} hint={across((h) => h.net_out)} />
          </div>
          <ul className="mt-4 grid gap-3 lg:grid-cols-2">
            {hosts.map((h) => <HostCard key={h.host} host={h} />)}
          </ul>
        </>
      )}
      <p className="mt-3 text-xs text-slate-500">
        Updates every few seconds from <span className="font-mono">{url}</span>.{" "}
        {can("admin") && <button className="underline hover:text-slate-300" onClick={() => save.mutate({ netdata_url: "" })}>Use a different source</button>}
      </p>
    </Card>
  );
}

function HostCard({ host }: { host: HostMetrics }) {
  const title = host.node_name ?? host.host;
  return (
    <li className="rounded-lg border border-slate-700/60 p-3">
      <div className="flex items-baseline justify-between">
        {host.node_id ? <Link className="font-medium text-indigo-300 hover:underline" to={`/nodes/${host.node_id}`}>{title}</Link> : <span className="font-medium">{title}</span>}
        {!host.node_id && <span className="text-xs text-slate-500">not a registered node</span>}
      </div>
      {host.error && !host.cpu && <p className="mt-2 text-xs text-slate-500">No data: {host.error}</p>}
      <div className="mt-2 grid grid-cols-2 gap-3">
        <Gauge name="CPU" series={host.cpu} stale={ageOf(host, host.cpu)} />
        <Gauge name="Memory" series={host.memory} stale={ageOf(host, host.memory)} />
      </div>
      <div className="mt-2 grid grid-cols-2 gap-3 text-xs text-slate-400">
        <Rate name="In" series={host.net_in} stale={ageOf(host, host.net_in)} />
        <Rate name="Out" series={host.net_out} stale={ageOf(host, host.net_out)} />
      </div>
    </li>
  );
}

/** How old a host's reading is when it can't be shown as current (the host has an error, or its newest point is over five minutes old). */
const ageOf = (h: HostMetrics, s: MetricSeries | undefined): number | undefined => (s ? staleAge(s.points, !!h.error) : undefined);

/**
 * `history` keeps the chart when the reading is out of date (the past is still worth seeing) but mutes it and says the
 * number is not current, so an old reading never looks like now. Without it the chart gives way to one line of words.
 */
export function Gauge({ name, series, stale, history }: { name: string; series?: MetricSeries; stale?: number; history?: boolean }) {
  if (!series) return <div className="text-xs text-slate-500">{name}: no data</div>;
  if (stale !== undefined && history) {
    return (
      <div className="text-slate-500">
        <div className="flex items-baseline justify-between text-xs"><span>{name}</span><span>No new readings. Last was {fmtPercent(series.latest)}, {ageWords(stale)} ago</span></div>
        <AreaChart points={series.points} label={`${name} usage, not current`} max={100} unit="%" />
      </div>
    );
  }
  if (stale !== undefined) return <div className="text-xs text-slate-500">{name}: no new readings. Last was {fmtPercent(series.latest)}, {ageWords(stale)} ago</div>;
  return (
    <div className={TONES[loadTone(series.latest)]}>
      <div className="flex items-baseline justify-between text-xs text-slate-400"><span>{name}</span><span className="text-sm font-semibold text-current">{fmtPercent(series.latest)}</span></div>
      <AreaChart points={series.points} label={`${name} usage`} max={100} unit="%" />
    </div>
  );
}

export function Rate({ name, series, stale, history }: { name: string; series?: MetricSeries; stale?: number; history?: boolean }) {
  if (series && stale !== undefined && history) {
    return (
      <div className="text-slate-500">
        <div className="flex justify-between"><span>{name}</span><span>No new readings ({ageWords(stale)} ago)</span></div>
        <AreaChart points={series.points} label={`Network ${name.toLowerCase()}, not current`} className="h-10 w-full" />
      </div>
    );
  }
  if (series && stale !== undefined) return <div className="text-slate-500">{name}: no new readings ({ageWords(stale)} ago)</div>;
  return (
    <div className="text-cyan-300">
      <div className="flex justify-between"><span>{name}</span><span>{series ? fmtRate(series.latest) : "–"}</span></div>
      {series && <AreaChart points={series.points} label={`Network ${name.toLowerCase()}`} className="h-10 w-full" />}
    </div>
  );
}

function Connect({ canEdit, onSave }: { canEdit: boolean; onSave: (url: string) => Promise<unknown> }) {
  const [draft, setDraft] = useState("");
  const [problem, setProblem] = useState("");
  const submit = async () => {
    const u = cleanUrl(draft);
    if (!u) { setProblem("That doesn't look like an http or https address."); return; }
    try { await onSave(u); setProblem(""); } catch (e) { setProblem(e instanceof Error ? e.message : "Could not save."); }
  };
  return (
    <Card title="Live metrics">
      <div className="flex items-start gap-3">
        <Activity className="mt-0.5 shrink-0 text-indigo-300" aria-hidden />
        <div className="flex-1">
          <p className="text-sm text-slate-300">
            Point Pi Controller at a Netdata server and every node's CPU, memory and network show up here, live. No embedding and nothing to click.
            A Netdata parent that your nodes stream to shows all of them at once.
          </p>
          {canEdit ? (
            <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
              <input className={inputClass + " mt-0"} aria-label="Netdata address" placeholder="192.168.4.171:19999" value={draft} onChange={(e) => setDraft(e.target.value)} />
              <Button type="submit">Connect</Button>
            </form>
          ) : <p className="mt-2 text-xs text-slate-500">An admin can connect a Netdata server.</p>}
          {problem && <p role="alert" className="mt-1 text-xs text-rose-300">{problem}</p>}
        </div>
      </div>
    </Card>
  );
}

/** One node's live CPU, memory and network, for the node page. */
export function NodeMetrics({ nodeId, nodeName, agentState, agentSeenAt }: { nodeId: number; nodeName: string; agentState?: string; agentSeenAt?: string }) {
  const sources = useMetricSources();
  const [seconds, setSeconds] = useState<number>(RANGES[0].seconds);
  const url = sources.data?.netdata_url ?? "";
  const metrics = useFleetMetrics(seconds, !!url);
  const host = metrics.data?.hosts.find((h) => h.node_id === nodeId);

  let body;
  if (sources.isLoading || (url && metrics.isLoading)) body = <Loading />;
  else if (sources.error) body = <ErrorState error={sources.error} />;
  else if (!url) body = <BuiltInHistory nodeId={nodeId} agentState={agentState} agentSeenAt={agentSeenAt} />;
  else if (metrics.error) body = <p role="alert" className="text-sm text-rose-300">Can't read metrics from {url}.</p>;
  else if (!host) body = <><BuiltInHistory nodeId={nodeId} agentState={agentState} agentSeenAt={agentSeenAt} /><p className="mt-3 text-xs text-slate-500">{url} has no machine named <span className="font-mono">{nodeName}</span>, so these charts come from the controller. Netdata's host name has to match the node's name.</p></>;
  else body = (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Gauge name="CPU" series={host.cpu} stale={ageOf(host, host.cpu)} />
        <Gauge name="Memory" series={host.memory} stale={ageOf(host, host.memory)} />
      </div>
      <div className="mt-3 grid gap-4 text-sm text-slate-400 sm:grid-cols-2">
        <Rate name="Network in" series={host.net_in} stale={ageOf(host, host.net_in)} />
        <Rate name="Network out" series={host.net_out} stale={ageOf(host, host.net_out)} />
      </div>
    </>
  );

  return (
    <Card
      title="Live metrics"
      action={url ? (
        <RangePicker value={seconds} options={RANGES} onChange={setSeconds} label="Time range" />
      ) : undefined}
    >
      {body}
    </Card>
  );
}

/** The controller's own history for a node: CPU, memory, disk, temperature and network, with no extra software. */
function BuiltInHistory({ nodeId, agentState, agentSeenAt }: { nodeId: number; agentState?: string; agentSeenAt?: string }) {
  const { can } = useAuth();
  const [seconds, setSeconds] = useState<number>(HISTORY_RANGES[1].seconds);
  const q = useNodeHistory(nodeId, seconds, can("operator"));
  if (!can("operator")) return <p className="text-sm text-slate-400">History for this node is shown to operators and admins.</p>;
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <p role="alert" className="text-sm text-rose-300">Can't read this node's history from the controller.</p>;
  const s = q.data.series;
  const problem = agentProblem(agentState, agentSeenAt);
  const temp = asSeries(s.temp);
  // Each series is judged by its own newest point, as on the node's cards: old readings are not shown as current.
  const nowMs = Date.now();
  const old = (pts: { t: number; v: number }[] | undefined) => staleAge(pts, problem !== "", nowMs);
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className={problem ? "text-xs text-amber-300" : "text-xs text-slate-400"} role={problem ? "status" : undefined}>{historyNote(q.data, new Date(), problem)}</p>
        <RangePicker value={seconds} options={HISTORY_RANGES} onChange={setSeconds} label="History range" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Gauge name="CPU" series={asSeries(s.cpu)} stale={old(s.cpu)} history />
        <Gauge name="Memory" series={asSeries(s.memory)} stale={old(s.memory)} history />
        <Gauge name="Disk" series={asSeries(s.disk)} stale={old(s.disk)} history />
        {temp ? (
          old(s.temp) !== undefined ? (
            <div className="text-slate-500">
              <div className="flex items-baseline justify-between text-xs"><span>Temperature</span><span>No new readings. Last was {temp.latest.toFixed(1)} °C, {ageWords(old(s.temp)!)} ago</span></div>
              <AreaChart points={temp.points} label="Temperature, not current" max={100} unit=" °C" />
            </div>
          ) : (
            <div className="text-amber-300">
              <div className="flex items-baseline justify-between text-xs text-slate-400"><span>Temperature</span><span className="text-sm font-semibold text-current">{temp.latest.toFixed(1)} °C</span></div>
              <AreaChart points={temp.points} label="Temperature" max={100} unit=" °C" />
            </div>
          )
        ) : <div className="text-xs text-slate-500">Temperature: no data</div>}
      </div>
      <div className="mt-3 grid gap-4 text-sm text-slate-400 sm:grid-cols-2">
        <Rate name="Network in" series={asSeries(s.net_in, bytesToKbit)} stale={old(s.net_in)} history />
        <Rate name="Network out" series={asSeries(s.net_out, bytesToKbit)} stale={old(s.net_out)} history />
      </div>
    </div>
  );
}
