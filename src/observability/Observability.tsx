import { useState } from "react";
import { ExternalLink, Eye, Trash2 } from "lucide-react";
import LiveMetrics from "./LiveMetrics";
import { useFleetUsage, useNodes } from "@/api/hooks";
import { Sparkline } from "@/components/Sparkline";
import { StatCard } from "@/components/display";
import { FleetDonut, FleetRangeBar, FleetUsageCards } from "./FleetSummary";
import { NodeBars } from "./NodeBars";
import { FLEET_RANGES } from "./nodeHistory";
import { statusCounts } from "@/lib/fleetState";
import { Button, Card, CodeBlock, ErrorState, Loading, NodeStatusBadge, inputClass } from "@/components/ui";
import { ago, useFleetHistory } from "./history";
import {
  NODE_EXPORTER_INSTALL, SIGNALS, TOOLS, cleanUrl, loadSaved, promtailConfig, prometheusConfig, save, type Saved, type Tool,
} from "./integrations";

/** Watch your fleet and connect the tools that watch it for you. */
export default function Observability() {
  const nodes = useNodes();
  const list = nodes.data?.nodes ?? [];
  const history = useFleetHistory(nodes.data?.nodes, nodes.dataUpdatedAt);
  const [saved, setSaved] = useState<Saved>(() => loadSaved());
  const [range, setRange] = useState<number>(FLEET_RANGES[1].seconds);
  const usage = useFleetUsage(range);

  const update = (next: Saved) => { setSaved(next); save(next); };

  if (nodes.isLoading) return <Loading />;
  if (nodes.error) return <ErrorState error={nodes.error} />;
  const ready = list.filter((n) => n.status === "ready").length;
  const counts = statusCounts(list);

  return (
    <div className="max-w-4xl space-y-8">
      <header>
        <h1 className="flex items-center gap-2 text-3xl font-bold"><Eye aria-hidden />Observe</h1>
        <p className="mt-2 dark:text-slate-400">
          Observability is how you find out what your systems are doing without logging in to each one.
          Start with the fleet view below, then plug in the tools the pros use.
        </p>
      </header>

      <Card title="Fleet right now">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard label="Nodes ready" value={`${ready}/${list.length}`} tone={counts.attention > 0 ? "warn" : "ok"}
            hint={counts.attention > 0 ? `${counts.attention} need a look` : counts.starting > 0 ? `${counts.starting} starting` : "all healthy"} />
          <FleetUsageCards usage={usage} range={range} />
        </div>
        <div className="mt-4"><FleetRangeBar usage={usage} range={range} onChange={setRange} /></div>
        <div className="mt-4"><NodeBars nodes={list} /></div>
        <div className="mt-4 grid items-center gap-4 md:grid-cols-[auto_1fr]">
          <FleetDonut nodes={list} />
          <div className="dark:text-indigo-400"><Sparkline values={history.map((h) => h.ready)} label="Ready nodes since you opened this page" /></div>
        </div>
        <p className="mt-1 text-xs text-slate-500">The ready-nodes line covers this visit only. The CPU and memory cards use the controller's own history, about a day of it, kept in memory.</p>
        {list.length > 0 && (
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">
            {list.map((n) => (
              <li key={n.id} className="flex items-center justify-between rounded-md border px-3 py-2 text-sm dark:border-slate-800">
                <span className="font-medium">{n.name}</span>
                <span className="flex items-center gap-2 text-xs text-slate-500">{ago(n.last_seen)}<NodeStatusBadge status={n.status} /></span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <LiveMetrics />

      <section aria-labelledby="signals">
        <h2 id="signals" className="text-lg font-semibold">The three signals</h2>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          {SIGNALS.map((s) => (
            <div key={s.name} className="rounded-lg border p-4 dark:border-slate-800">
              <div className="font-medium">{s.name} <span className="text-sm font-normal text-slate-500">· {s.tool}</span></div>
              <p className="mt-1 text-sm dark:text-slate-400">{s.question}</p>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="tools" className="space-y-3">
        <h2 id="tools" className="text-lg font-semibold">Your other tools</h2>
        <p className="text-sm text-slate-500">Paste the address of each tool you run to get a link to it here. It is saved in this browser only. Live charts come from Netdata above.</p>
        {TOOLS.filter((t) => t.id !== "netdata").map((t) => <ToolRow key={t.id} tool={t} url={saved[t.id]} onChange={(u) => update({ ...saved, [t.id]: u })} onClear={() => { const { [t.id]: _drop, ...rest } = saved; void _drop; update(rest); }} />)}
      </section>

      <Recipes nodesIps={list} lokiUrl={saved.loki} />
    </div>
  );
}

function ToolRow({ tool, url, onChange, onClear }: { tool: Tool; url?: string; onChange: (u: string) => void; onClear: () => void }) {
  const [draft, setDraft] = useState("");
  const [bad, setBad] = useState(false);
  const commit = () => {
    const u = cleanUrl(draft);
    if (!u) { setBad(true); return; }
    setBad(false); setDraft(""); onChange(u);
  };
  return (
    <div className="rounded-lg border p-4 dark:border-slate-800">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-medium">{tool.name}</div>
          <p className="text-sm text-slate-500">{tool.does}</p>
        </div>
        {url && (
          <div className="flex items-center gap-2 text-sm">
            <a className="flex items-center gap-1 hover:underline dark:text-indigo-400" href={url + tool.path} target="_blank" rel="noopener noreferrer">
              {url}<ExternalLink size={12} aria-hidden />
            </a>
            <Button variant="outline" aria-label={`Forget ${tool.name}`} onClick={onClear}><Trash2 size={14} aria-hidden /></Button>
          </div>
        )}
      </div>
      {!url && (
        <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); commit(); }}>
          <input className={inputClass + " mt-0"} aria-label={`${tool.name} address`} placeholder={`pi-04.local:${tool.defaultPort}`} value={draft} onChange={(e) => setDraft(e.target.value)} />
          <Button type="submit">Connect</Button>
        </form>
      )}
      {bad && <p role="alert" className="mt-1 text-xs text-red-600">That doesn't look like an http or https address.</p>}
    </div>
  );
}

function Copyable({ title, text }: { title: string; text: string }) {
  return (
    <div>
      <div className="mb-2 text-sm font-medium">{title}</div>
      <CodeBlock label={title} text={text} />
    </div>
  );
}

function Recipes({ nodesIps, lokiUrl }: { nodesIps: Parameters<typeof prometheusConfig>[0]; lokiUrl?: string }) {
  return (
    <Card title="Setup recipes made from your nodes">
      <div className="space-y-5">
        <Copyable title="1. Install node_exporter on each node" text={NODE_EXPORTER_INSTALL} />
        <Copyable title="2. Prometheus: scrape every registered node" text={prometheusConfig(nodesIps)} />
        <Copyable title="3. Promtail: ship logs to Loki (edit the host name per node)"
          text={promtailConfig(lokiUrl ?? "http://<loki-host>:3100", { name: nodesIps[0]?.name ?? "my-pi" })} />
      </div>
    </Card>
  );
}
