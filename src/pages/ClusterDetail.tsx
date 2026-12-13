import { useParams } from "react-router-dom";
import { useCluster, useClusterNodes, valid } from "@/api/hooks";
import NodeTable from "@/components/NodeTable";
import { Card, ErrorState, Loading, StatusBadge } from "@/components/ui";

export default function ClusterDetail() {
  const id = Number(useParams().id);
  const cluster = useCluster(id);
  const nodes = useClusterNodes(id);

  if (!valid(id)) return <ErrorState error={new Error("Invalid cluster id")} />;
  if (cluster.isLoading) return <Loading />;
  if (cluster.error || !cluster.data) return <ErrorState error={cluster.error ?? new Error("Cluster not found")} />;
  const c = cluster.data;

  return (
    <div className="space-y-6">
      <h1 className="flex items-center gap-3 text-2xl font-bold">{c.name}<StatusBadge status={c.status} /></h1>
      <Card title="Details">
        <dl className="grid grid-cols-2 gap-4 text-sm md:grid-cols-3">
          <div><dt className="text-slate-500">Description</dt><dd className="font-medium">{c.description || "–"}</dd></div>
          <div><dt className="text-slate-500">Kubernetes version</dt><dd className="font-medium">{c.version || "–"}</dd></div>
          <div><dt className="text-slate-500">API endpoint</dt><dd className="font-mono font-medium">{c.master_endpoint || "–"}</dd></div>
        </dl>
      </Card>
      <Card title="Nodes">
        {nodes.isLoading ? <Loading /> : nodes.error ? <ErrorState error={nodes.error} /> : <NodeTable nodes={nodes.data?.nodes ?? []} />}
      </Card>
    </div>
  );
}
