import { useNavigate, useParams } from "react-router-dom";
import { useCluster, useClusterNodes, useDeleteCluster, valid } from "@/api/hooks";
import { useAuth } from "@/auth/AuthContext";
import NodeTable from "@/components/NodeTable";
import { Button, Card, ErrorState, LinkButton, Loading, StatusBadge } from "@/components/ui";
import { Compass } from "lucide-react";

export default function ClusterDetail() {
  const id = Number(useParams().id);
  const cluster = useCluster(id);
  const nodes = useClusterNodes(id);
  const nav = useNavigate();
  const { can } = useAuth();
  const del = useDeleteCluster();

  if (!valid(id)) return <ErrorState error={new Error("Invalid cluster id")} />;
  if (cluster.isLoading) return <Loading />;
  if (cluster.error || !cluster.data) return <ErrorState error={cluster.error ?? new Error("Cluster not found")} />;
  const c = cluster.data;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="flex items-center gap-3 text-2xl font-bold">{c.name}<StatusBadge status={c.status} /></h1>
        <div className="flex gap-2">
          {(c.status === "active" || c.status === "degraded") && (
            <LinkButton to={`/clusters/${id}/explore`}><Compass size={16} /> Explore</LinkButton>
          )}
        {can("admin") && (
          <Button variant="danger" disabled={del.isPending}
            onClick={() => { if (confirm(`Delete cluster ${c.name}?`)) del.mutate(id, { onSuccess: () => nav("/clusters") }); }}>
            Delete
          </Button>
        )}
        </div>
      </div>
      {del.error && <ErrorState error={del.error} />}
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
