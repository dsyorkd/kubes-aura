import { useNavigate, useParams } from "react-router-dom";
import { useCluster, useClusterNodes, useDeleteCluster, valid } from "@/api/hooks";
import { useAuth } from "@/auth/AuthContext";
import NodeTable from "@/components/NodeTable";
import { Button, Card, ErrorState, LinkButton, Loading, StatusBadge } from "@/components/ui";
import { Compass } from "lucide-react";
import type { Cluster } from "@/api/types";
import { DEFAULT_POD_CIDR, DEFAULT_SERVICE_CIDR } from "@/network/clusterNetwork";
import { confirmDialog } from "@/components/dialogs";

function NetworkCard({ cluster }: { cluster: Cluster }) {
  const n = cluster.network ?? {};
  const cni = n.cni === "none" ? "None (bring your own)" : `Flannel${n.flannel_backend ? ` · ${n.flannel_backend}` : ""}`;
  const items: [string, string][] = [
    ["Pod range", n.pod_cidr || `${DEFAULT_POD_CIDR} (default)`],
    ["Service range", n.service_cidr || `${DEFAULT_SERVICE_CIDR} (default)`],
    ["Cluster DNS", n.cluster_dns || "default"],
    ["Pod network", cni],
    ["Extra API names", n.tls_sans?.join(", ") || "–"],
  ];
  return (
    <Card title="Networking">
      <dl className="grid grid-cols-2 gap-4 text-sm md:grid-cols-3">
        {items.map(([k, v]) => <div key={k}><dt className="text-slate-500">{k}</dt><dd className="font-mono font-medium">{v}</dd></div>)}
      </dl>
    </Card>
  );
}

export default function ClusterDetail() {
  const id = Number(useParams().id);
  const del = useDeleteCluster();
  // While the delete runs and after it, the cluster's queries stop, so the page does not ask for a cluster that is gone
  // (closing the confirm dialog refocuses the window, which would refetch them at that moment).
  const gone = del.isPending || del.isSuccess;
  const cluster = useCluster(id, !gone);
  const nodes = useClusterNodes(id, !gone);
  const nav = useNavigate();
  const { can } = useAuth();

  if (!valid(id)) return <ErrorState error={new Error("Invalid cluster id")} />;
  if (cluster.isLoading || del.isSuccess) return <Loading />;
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
            onClick={async () => { if (await confirmDialog({ title: "Delete cluster", message: `Delete cluster ${c.name}?`, confirmLabel: "Delete", danger: true })) del.mutate(id, { onSuccess: () => nav("/clusters") }); }}>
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
      {c.status_message && (
        <p role="status" className={`rounded-lg border p-3 text-sm ${c.status === "failed" ? "border-red-500/40 text-red-300" : "border-slate-700 text-slate-300"}`}>
          {c.status_message}
        </p>
      )}
      <NetworkCard cluster={c} />
      <Card title="Nodes">
        {nodes.isLoading ? <Loading /> : nodes.error ? <ErrorState error={nodes.error} /> : <NodeTable nodes={nodes.data?.nodes ?? []} />}
      </Card>
    </div>
  );
}
