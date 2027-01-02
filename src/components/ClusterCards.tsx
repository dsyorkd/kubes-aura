import { useState } from "react";
import { Link } from "react-router-dom";
import type { Cluster } from "@/api/types";
import { StatusDot, filterRows } from "@/components/display";
import { Empty, inputClass } from "@/components/ui";
import { GROUP_LABEL, GROUP_TONE, clusterGroup, type ClusterGroup } from "@/lib/clusterState";

/** Servers and workers per cluster id. `undefined` means the node list is not available; a loaded list that has no node for a cluster means it has none. */
type Members = Map<number, { servers: number; workers: number }> | undefined;

const FILTERS: { value: "" | ClusterGroup; label: string }[] = [
  { value: "", label: "All" }, { value: "healthy", label: "Healthy" }, { value: "starting", label: "Starting" }, { value: "attention", label: "Needs a look" },
];

/** The cluster list as cards you can search and filter by state. Each card is one link to the cluster. */
export default function ClusterCards({ clusters, members }: { clusters: Cluster[]; members: Members }) {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<"" | ClusterGroup>("");
  if (clusters.length === 0) return <Empty>No clusters yet.</Empty>;
  const shown = filterRows(clusters, query, (c) => `${c.name} ${c.description} ${c.master_endpoint} ${c.version}`, [[(c) => clusterGroup(c.status), group]]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <input className={`${inputClass} max-w-xs`} type="search" placeholder="Search clusters" aria-label="Search clusters" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div role="group" aria-label="Show clusters" className="inline-flex overflow-hidden rounded-md border border-slate-700">
          {FILTERS.map((f) => (
            <button key={f.value} type="button" aria-pressed={f.value === group} onClick={() => setGroup(f.value)}
              className={`px-2.5 py-1 text-xs font-medium ${f.value === group ? "bg-cyan-500/20 text-cyan-200" : "text-slate-300 hover:bg-slate-800"}`}>{f.label}</button>
          ))}
        </div>
      </div>
      {shown.length === 0 ? <Empty>No clusters match.</Empty> : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((c) => <li key={c.id} className="min-w-0"><ClusterCard cluster={c} members={members ? (members.get(c.id) ?? { servers: 0, workers: 0 }) : undefined} /></li>)}
        </ul>
      )}
    </div>
  );
}

function ClusterCard({ cluster: c, members }: { cluster: Cluster; members: { servers: number; workers: number } | undefined }) {
  const g = clusterGroup(c.status);
  const nodes = members ? members.servers + members.workers : undefined;
  return (
    <Link to={`/clusters/${c.id}`}
      className="block h-full rounded-xl border border-slate-700/60 bg-slate-900/70 p-4 transition-colors hover:border-cyan-400/40 hover:bg-slate-800/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate font-medium">{c.name}</div>
          <div className="truncate text-sm text-slate-400">{c.description || c.master_endpoint || "–"}</div>
        </div>
        <StatusDot tone={GROUP_TONE[g]} label={c.status.replace(/_/g, " ")} pulse={g === "starting"} />
      </div>
      <dl className="mt-3 grid grid-cols-[1fr_2fr_1fr] gap-2 text-xs">
        <Fact label="Nodes" value={nodes === undefined ? "–" : String(nodes)} sub={members ? `${members.servers} server${members.servers === 1 ? "" : "s"}` : undefined} />
        <Fact label="Version" value={c.version || "–"} />
        <Fact label="Setup" value={c.ha ? "HA" : "single"} />
      </dl>
      {g === "attention" && c.status_message && <p className="mt-3 line-clamp-2 text-xs text-amber-300">{c.status_message}</p>}
      <span className="sr-only">{GROUP_LABEL[g]}</span>
    </Link>
  );
}

function Fact({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-slate-400">{label}</dt>
      <dd className="truncate font-mono text-sm text-slate-100" title={value}>{value}</dd>
      {sub && <dd className="truncate text-slate-400">{sub}</dd>}
    </div>
  );
}
