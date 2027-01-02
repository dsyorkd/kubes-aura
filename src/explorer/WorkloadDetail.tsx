import { confirmDialog, numberDialog } from "@/components/dialogs";
import { RefreshCw, Scaling } from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
import { Button, Card, Empty, ErrorState, fmtTime, Loading, StatusBadge } from "@/components/ui";
import { DataGrid, ProgressBar, StatCard } from "@/components/display";
import { useObjectAction, useWorkloadDescription } from "./hooks";
import { Conditions, Fact } from "./PodDetail";
import { podTone } from "./PodsTab";

const PLURAL: Record<string, string> = { Deployment: "deployments", StatefulSet: "statefulsets", DaemonSet: "daemonsets" };
const rolloutTone = { complete: "ready", progressing: "pending", stalled: "failed" } as const;

/** A Deployment, StatefulSet or DaemonSet: replica counts, rollout state, its pods and events, with scale and restart. */
export default function WorkloadDetail({ clusterId, kind, namespace, name, onClose, onPod }: {
  clusterId: number; kind: string; namespace: string; name: string; onClose: () => void; onPod: (ns: string, name: string) => void;
}) {
  const wl = useWorkloadDescription(clusterId, kind, namespace, name);
  const ref = { group: "apps", version: "v1", resource: PLURAL[kind] ?? "deployments" };
  const action = useObjectAction(clusterId, ref);
  const { can } = useAuth();
  const d = wl.data;
  const obj = { name, namespace, created_at: "" };

  const scale = async () => {
    const n = await numberDialog({
      title: "Scale", message: `Scale ${name} to how many replicas?`, confirmLabel: "Scale",
      number: { label: "Replicas", initial: d?.desired ?? 1, min: 0, max: 1000 },
    });
    if (n !== null) action.mutate({ obj, action: { kind: "scale", replicas: n } });
  };

  return (
    <Card title={`${kind} ${namespace}/${name}`} action={<Button variant="outline" onClick={onClose}>Close</Button>}>
      {wl.isLoading ? <Loading /> : wl.error || !d ? <ErrorState error={wl.error ?? new Error("Workload not found")} /> : (
        <div className="space-y-5 text-sm">
          {action.error && <ErrorState error={action.error} />}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatCard label="Ready" value={`${d.ready}/${d.desired}`} tone={d.ready >= d.desired ? "ok" : "warn"}>
              <ProgressBar value={d.ready} total={Math.max(d.desired, 1)} tone={d.ready >= d.desired ? "ok" : "warn"} label="Ready replicas" />
            </StatCard>
            <StatCard label="Updated" value={d.updated} hint={`of ${d.desired}`} />
            <StatCard label="Available" value={d.available} hint={`of ${d.desired}`} />
            <StatCard label="Rollout" value={<StatusBadge status={rolloutTone[d.rollout]} label={d.rollout} />} />
          </div>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-3">
            <Fact label="Strategy">{d.strategy || "–"}</Fact>
            <Fact label="Selector"><span className="font-mono text-xs">{d.selector || "–"}</span></Fact>
            <Fact label="Images"><span className="font-mono text-xs">{d.images.join(", ")}</span></Fact>
          </dl>
          {can("operator") && (
            <div className="flex gap-2">
              {kind !== "DaemonSet" && <Button variant="outline" disabled={action.isPending} onClick={scale}><Scaling size={14} /> Scale</Button>}
              <Button variant="outline" disabled={action.isPending}
                onClick={async () => { if (await confirmDialog({ title: "Restart", message: `Restart ${name}? Its pods are replaced one at a time.`, confirmLabel: "Restart" })) action.mutate({ obj, action: { kind: "restart" } }); }}>
                <RefreshCw size={14} /> Restart
              </Button>
            </div>
          )}
          <Conditions items={d.conditions} />
          <section aria-label="Pods">
            <h3 className="mb-2 font-medium">Pods</h3>
            {d.pods.length === 0 ? <Empty>No pods.</Empty> : (
              <DataGrid rows={d.pods} rowKey={(p) => p.name} columns={[
                { header: "Name", mono: true, cell: (p) => <button className="text-cyan-300 hover:underline" onClick={() => onPod(p.namespace, p.name)}>{p.name}</button> },
                { header: "Status", cell: (p) => <StatusBadge status={podTone(p.status)} label={p.status} /> },
                { header: "Ready", cell: (p) => p.ready },
                { header: "Restarts", cell: (p) => p.restarts },
                { header: "Node", cell: (p) => p.node_name || "–" },
              ]} />
            )}
          </section>
          <section aria-label="Events">
            <h3 className="mb-2 font-medium">Events</h3>
            {d.events.length === 0 ? <Empty>No events.</Empty> : (
              <DataGrid rows={[...d.events].reverse()} rowKey={(e) => `${e.reason}/${e.last_seen}/${e.message}`} pageSize={10} columns={[
                { header: "Type", cell: (e) => <StatusBadge status={e.type === "Warning" ? "failed" : "ready"} label={e.type || "Normal"} /> },
                { header: "Reason", cell: (e) => e.reason },
                { header: "Message", cell: (e) => e.message },
                { header: "Last seen", cell: (e) => <span className="text-slate-500">{fmtTime(e.last_seen)}</span> },
              ]} />
            )}
          </section>
        </div>
      )}
    </Card>
  );
}
