import { Card, DataTable, Empty, ErrorState, Loading, StatusBadge } from "@/components/ui";
import { useKubeServices, useWorkloads } from "./hooks";

export default function WorkloadsTab({ clusterId, namespace }: { clusterId: number; namespace: string }) {
  const workloads = useWorkloads(clusterId, namespace);
  const services = useKubeServices(clusterId, namespace);

  return (
    <div className="space-y-6">
      <Card title="Workloads">
        {workloads.isLoading ? <Loading /> : workloads.error ? <ErrorState error={workloads.error} /> : (workloads.data ?? []).length === 0 ? <Empty>Nothing deployed here yet.</Empty> : (
          <DataTable rows={workloads.data ?? []} rowKey={(w) => `${w.kind}/${w.namespace}/${w.name}`} columns={[
            { header: "Name", mono: true, cell: (w) => w.name },
            { header: "Kind", cell: (w) => w.kind },
            { header: "Namespace", cell: (w) => w.namespace },
            { header: "Ready", cell: (w) => <StatusBadge status={w.ready >= w.desired ? "ready" : "pending"} label={`${w.ready}/${w.desired}`} /> },
            { header: "Images", mono: true, cell: (w) => w.images.join(", ") },
          ]} />
        )}
      </Card>
      <Card title="Services">
        {services.isLoading ? <Loading /> : services.error ? <ErrorState error={services.error} /> : (services.data ?? []).length === 0 ? <Empty>No services.</Empty> : (
          <DataTable rows={services.data ?? []} rowKey={(s) => `${s.namespace}/${s.name}`} columns={[
            { header: "Name", mono: true, cell: (s) => s.name },
            { header: "Namespace", cell: (s) => s.namespace },
            { header: "Type", cell: (s) => s.type },
            { header: "Cluster IP", mono: true, cell: (s) => s.cluster_ip || "–" },
            { header: "External", mono: true, cell: (s) => s.external_ips.join(", ") || "–" },
            { header: "Ports", mono: true, cell: (s) => s.ports.join(", ") },
          ]} />
        )}
      </Card>
    </div>
  );
}
