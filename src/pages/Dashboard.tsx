import { Link } from "react-router-dom";
import { useClusters, useMetrics, useNodes } from "@/api/hooks";
import { Card, ErrorState, Loading, Stat, StatusBadge, fmtBytes } from "@/components/ui";

export default function Dashboard() {
  const nodes = useNodes();
  const clusters = useClusters();
  const metrics = useMetrics();

  if (nodes.isLoading || clusters.isLoading) return <Loading />;
  if (nodes.error || clusters.error) return <ErrorState error={nodes.error ?? clusters.error} />;

  const list = nodes.data?.nodes ?? [];
  const ready = list.filter((n) => n.status === "ready").length;
  const attention = list.filter((n) => ["failed", "not_ready"].includes(n.status));
  const uptime = metrics.data ? `${Math.floor(metrics.data.uptime_seconds / 3600)}h` : "–";

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Dashboard</h1>
      <Card>
        <dl className="grid grid-cols-2 gap-6 md:grid-cols-4">
          <Stat label="Nodes" value={nodes.data?.total ?? 0} />
          <Stat label="Ready" value={`${ready}/${list.length}`} />
          <Stat label="Clusters" value={clusters.data?.total ?? 0} />
          <Stat label="Controller uptime" value={uptime} />
        </dl>
      </Card>
      <div className="grid gap-6 md:grid-cols-2">
        <Card title="Needs attention">
          {attention.length === 0 ? <p className="text-sm text-slate-500">All nodes healthy.</p> : (
            <ul className="space-y-2">
              {attention.map((n) => (
                <li key={n.id} className="flex items-center justify-between text-sm">
                  <Link className="font-medium hover:underline" to={`/nodes/${n.id}`}>{n.name}</Link>
                  <StatusBadge status={n.status} />
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Controller">
          {metrics.data ? (
            <dl className="grid grid-cols-2 gap-4 text-sm">
              <div><dt className="text-slate-500">Memory in use</dt><dd>{fmtBytes(metrics.data.memory_alloc)}</dd></div>
              <div><dt className="text-slate-500">Goroutines</dt><dd>{metrics.data.goroutines_count}</dd></div>
            </dl>
          ) : <p className="text-sm text-slate-500">Metrics unavailable.</p>}
        </Card>
      </div>
    </div>
  );
}
