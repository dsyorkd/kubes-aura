import { Lock, Unlock } from "lucide-react";
import { useState } from "react";
import { useAuth } from "@/auth/AuthContext";
import { Button, Card, Empty, ErrorState, fmtBytes, Loading } from "@/components/ui";
import { DataGrid, ProgressBar, StatusDot } from "@/components/display";
import type { KubeNodeDescription } from "@/api/types";
import { useKubeNodes, useNodeDescription, useObjectAction } from "./hooks";
import { Conditions, Fact } from "./PodDetail";
import { podTone } from "./PodsTab";
import { StatusBadge } from "@/components/ui";

/** The cluster's Kubernetes nodes: capacity against what pods have asked for, taints, conditions and the pods on each. */
export default function NodesTab({ clusterId }: { clusterId: number }) {
  const nodes = useKubeNodes(clusterId);
  if (nodes.isLoading) return <Loading />;
  if (nodes.error) return <ErrorState error={nodes.error} />;
  if ((nodes.data ?? []).length === 0) return <Empty>This cluster reports no nodes.</Empty>;
  return <div className="space-y-6">{(nodes.data ?? []).map((n) => <NodeCard key={n.name} clusterId={clusterId} name={n.name} />)}</div>;
}

const cores = (m: number) => `${(m / 1000).toFixed(m % 1000 === 0 ? 0 : 2)} cores`;

function NodeCard({ clusterId, name }: { clusterId: number; name: string }) {
  const q = useNodeDescription(clusterId, name);
  const action = useObjectAction(clusterId, { group: "", version: "v1", resource: "nodes" });
  const { can } = useAuth();
  const [showPods, setShowPods] = useState(false);
  const d: KubeNodeDescription | undefined = q.data;
  if (q.isLoading) return <Card title={name}><Loading /></Card>;
  if (q.error || !d) return <Card title={name}><ErrorState error={q.error ?? new Error("Node not found")} /></Card>;
  const obj = { name, created_at: "" };

  return (
    <Card title={name} action={
      <span className="flex items-center gap-3">
        <StatusDot tone={d.ready ? "ok" : "bad"} label={d.ready ? "Ready" : "Not ready"} />
        {!d.schedulable && <StatusBadge status="pending" label="Cordoned" />}
        {can("admin") && (d.schedulable
          ? <Button variant="outline" aria-label={`Cordon ${name}`} disabled={action.isPending}
            onClick={() => { if (confirm(`Cordon ${name}? No new pods will be placed on it.`)) action.mutate({ obj, action: { kind: "cordon", schedulable: false } }); }}><Lock size={14} /> Cordon</Button>
          : <Button variant="outline" aria-label={`Uncordon ${name}`} disabled={action.isPending}
            onClick={() => action.mutate({ obj, action: { kind: "cordon", schedulable: true } })}><Unlock size={14} /> Uncordon</Button>)}
      </span>}>
      <div className="space-y-4 text-sm">
        {action.error && <ErrorState error={action.error} />}
        <div className="grid gap-3 sm:grid-cols-3">
          <ProgressBar label={`${name} CPU requested`} value={d.cpu_requested_millicores} total={d.cpu_capacity_millicores}
            caption={`CPU requested: ${cores(d.cpu_requested_millicores)} of ${cores(d.cpu_capacity_millicores)}`} />
          <ProgressBar label={`${name} memory requested`} value={d.memory_requested_bytes} total={d.memory_capacity_bytes}
            caption={`Memory requested: ${fmtBytes(d.memory_requested_bytes)} of ${fmtBytes(d.memory_capacity_bytes)}`} />
          <ProgressBar label={`${name} pods`} value={d.pod_count} total={d.pod_capacity}
            caption={`Pods: ${d.pod_count} of ${d.pod_capacity}`} />
        </div>
        <p className="text-xs text-slate-500">Bars show what pods have asked for, not what they use right now.</p>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-4">
          <Fact label="Roles">{d.roles.join(", ") || "worker"}</Fact>
          <Fact label="Kubelet">{d.kubelet_version}</Fact>
          <Fact label="OS">{d.os} ({d.arch})</Fact>
          <Fact label="Kernel">{d.kernel}</Fact>
          <Fact label="Runtime">{d.container_runtime}</Fact>
          <Fact label="Addresses"><span className="font-mono text-xs">{d.addresses.join(", ") || "–"}</span></Fact>
          <Fact label="Taints"><span className="font-mono text-xs">{d.taints.join(", ") || "none"}</span></Fact>
        </dl>
        <Conditions items={d.conditions} />
        <div>
          <Button variant="outline" onClick={() => setShowPods(!showPods)}>{showPods ? "Hide pods" : `Show ${d.pod_count} pods`}</Button>
          {showPods && (
            <div className="mt-3">
              <DataGrid rows={d.pods} rowKey={(p) => `${p.namespace}/${p.name}`} searchText={(p) => `${p.name} ${p.namespace}`} pageSize={15} columns={[
                { header: "Name", mono: true, sort: (p) => p.name, cell: (p) => p.name },
                { header: "Namespace", sort: (p) => p.namespace, cell: (p) => p.namespace },
                { header: "Status", cell: (p) => <StatusBadge status={podTone(p.status)} label={p.status} /> },
                { header: "Ready", cell: (p) => p.ready },
              ]} />
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
