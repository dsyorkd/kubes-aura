import { confirmDialog } from "@/components/dialogs";
import { useState } from "react";
import { ScrollText, Trash2 } from "lucide-react";
import type { KubePod } from "@/api/types";
import { useAuth } from "@/auth/AuthContext";
import { Button, Card, Empty, ErrorState, fmtBytes, fmtTime, Loading, StatusBadge } from "@/components/ui";
import { DataGrid, StatCard } from "@/components/display";
import LogsCard from "./LogsCard";
import PodDetail from "./PodDetail";
import { useDeletePod, usePodUsage, usePods } from "./hooks";

/** Pod status words kubectl uses, mapped to the badge colours. */
export const podTone = (status: string) =>
  status === "Running" || status === "Completed" || status === "Succeeded" ? "ready"
    : status === "Pending" || status === "ContainerCreating" || status === "Terminating" || status.startsWith("Init:") ? "pending"
      : "failed";

export default function PodsTab({ clusterId, namespace }: { clusterId: number; namespace: string }) {
  const pods = usePods(clusterId, namespace);
  const del = useDeletePod(clusterId);
  const { can } = useAuth();
  const [selected, setSelected] = useState<KubePod | null>(null);
  const usage = usePodUsage(clusterId, namespace);
  const used = new Map((usage.data?.items ?? []).map((u) => [`${u.namespace}/${u.name}`, u]));
  const [detail, setDetail] = useState<KubePod | null>(null);

  if (pods.isLoading) return <Loading />;
  if (pods.error) return <ErrorState error={pods.error} />;
  const rows = pods.data ?? [];
  const tally = { ready: 0, pending: 0, failed: 0 };
  for (const p of rows) tally[podTone(p.status) === "ready" ? "ready" : podTone(p.status) === "pending" ? "pending" : "failed"]++;

  return (
    <div className="space-y-6">
      {del.error && <ErrorState error={del.error} />}
      {selected && <LogsCard key={`${selected.namespace}/${selected.name}`} clusterId={clusterId} pod={selected} onClose={() => setSelected(null)} />}
      {rows.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCard label="Pods" value={rows.length} />
          <StatCard label="Running" value={tally.ready} tone="ok" />
          <StatCard label="Starting" value={tally.pending} tone={tally.pending ? "warn" : "muted"} />
          <StatCard label="Failing" value={tally.failed} tone={tally.failed ? "bad" : "muted"} />
        </div>
      )}
      {detail && <PodDetail key={`${detail.namespace}/${detail.name}`} clusterId={clusterId} namespace={detail.namespace} name={detail.name}
        onClose={() => setDetail(null)} onLogs={can("operator") ? () => setSelected(detail) : undefined} />}
      <Card>
        {rows.length === 0 ? <Empty>No pods here yet.</Empty> : (
          <DataGrid rows={rows} rowKey={(p) => `${p.namespace}/${p.name}`}
            searchText={(p) => `${p.name} ${p.namespace} ${p.node_name} ${p.status}`}
            filters={[{ label: "Status", pick: (p) => p.status }, { label: "Node", pick: (p) => p.node_name || "–" }]}
            columns={[
            { header: "Name", mono: true, sort: (p) => p.name, cell: (p) => <button className="text-left text-cyan-300 hover:underline" onClick={() => setDetail(p)}>{p.name}</button> },
            { header: "Namespace", sort: (p) => p.namespace, cell: (p) => p.namespace },
            { header: "Status", sort: (p) => p.status, cell: (p) => <StatusBadge status={podTone(p.status)} label={p.status} /> },
            { header: "Ready", cell: (p) => p.ready },
            { header: "Restarts", sort: (p) => p.restarts, cell: (p) => p.restarts },
            { header: "Node", cell: (p) => p.node_name || "–" },
            ...(usage.data?.available ? [
              { header: "CPU", mono: true, sort: (p: KubePod) => used.get(`${p.namespace}/${p.name}`)?.cpu_millicores ?? -1, cell: (p: KubePod) => { const u = used.get(`${p.namespace}/${p.name}`); return u ? `${u.cpu_millicores}m` : "–"; } },
              { header: "Memory", mono: true, sort: (p: KubePod) => used.get(`${p.namespace}/${p.name}`)?.memory_bytes ?? -1, cell: (p: KubePod) => { const u = used.get(`${p.namespace}/${p.name}`); return u ? fmtBytes(u.memory_bytes) : "–"; } },
            ] : []),
            { header: "Age", sort: (p) => p.created_at, cell: (p) => <span className="text-slate-500">{fmtTime(p.created_at)}</span> },
            { header: "", action: true, cell: (p) => can("operator") && (
              <>
                <Button variant="outline" aria-label={`Logs of ${p.name}`} onClick={() => setSelected(p)}><ScrollText size={14} /> Logs</Button>{" "}
                <Button variant="outline" aria-label={`Delete ${p.name}`} disabled={del.isPending}
                  onClick={async () => { if (await confirmDialog({ title: "Delete pod", message: `Delete pod ${p.name}? Its controller will start a new one.`, confirmLabel: "Delete", danger: true })) del.mutate(p); }}>
                  <Trash2 size={14} />
                </Button>
              </>
            ) },
          ]} />
        )}
      </Card>
    </div>
  );
}
