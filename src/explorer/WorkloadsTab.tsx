import { useState } from "react";
import PodDetail from "./PodDetail";
import WorkloadDetail from "./WorkloadDetail";
import { DataGrid, ProgressBar } from "@/components/display";
import { Card, Empty, ErrorState, Loading, StatusBadge } from "@/components/ui";
import { useKubeServices, useWorkloads } from "./hooks";

export default function WorkloadsTab({ clusterId, namespace }: { clusterId: number; namespace: string }) {
  const workloads = useWorkloads(clusterId, namespace);
  const services = useKubeServices(clusterId, namespace);
  const [open, setOpen] = useState<{ kind: string; namespace: string; name: string } | null>(null);
  const [pod, setPod] = useState<{ namespace: string; name: string } | null>(null);

  return (
    <div className="space-y-6">
      {pod && <PodDetail key={`${pod.namespace}/${pod.name}`} clusterId={clusterId} namespace={pod.namespace} name={pod.name} onClose={() => setPod(null)} />}
      {open && <WorkloadDetail key={`${open.kind}/${open.namespace}/${open.name}`} clusterId={clusterId} {...open} onClose={() => setOpen(null)} onPod={(ns, n) => setPod({ namespace: ns, name: n })} />}
      <Card title="Workloads">
        {workloads.isLoading ? <Loading /> : workloads.error ? <ErrorState error={workloads.error} /> : (workloads.data ?? []).length === 0 ? <Empty>Nothing deployed here yet.</Empty> : (
          <DataGrid rows={workloads.data ?? []} rowKey={(w) => `${w.kind}/${w.namespace}/${w.name}`}
            searchText={(w) => `${w.name} ${w.namespace} ${w.images.join(" ")}`} filters={[{ label: "Kind", pick: (w) => w.kind }]} columns={[
            { header: "Name", mono: true, sort: (w) => w.name, cell: (w) => <button className="text-left text-cyan-300 hover:underline" onClick={() => setOpen({ kind: w.kind, namespace: w.namespace, name: w.name })}>{w.name}</button> },
            { header: "Kind", cell: (w) => w.kind },
            { header: "Namespace", sort: (w) => w.namespace, cell: (w) => w.namespace },
            { header: "Ready", sort: (w) => w.ready - w.desired, cell: (w) => (
              <div className="flex items-center gap-2"><StatusBadge status={w.ready >= w.desired ? "ready" : "pending"} label={`${w.ready}/${w.desired}`} />
                <div className="w-20"><ProgressBar value={w.ready} total={Math.max(w.desired, 1)} tone={w.ready >= w.desired ? "ok" : "warn"} label={`${w.name} ready`} /></div></div>) },
            { header: "Images", mono: true, cell: (w) => w.images.join(", ") },
          ]} />
        )}
      </Card>
      <Card title="Services">
        {services.isLoading ? <Loading /> : services.error ? <ErrorState error={services.error} /> : (services.data ?? []).length === 0 ? <Empty>No services.</Empty> : (
          <DataGrid rows={services.data ?? []} rowKey={(s) => `${s.namespace}/${s.name}`}
            searchText={(s) => `${s.name} ${s.namespace} ${s.cluster_ip}`} filters={[{ label: "Type", pick: (s) => s.type }]} columns={[
            { header: "Name", mono: true, sort: (s) => s.name, cell: (s) => s.name },
            { header: "Namespace", sort: (s) => s.namespace, cell: (s) => s.namespace },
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
