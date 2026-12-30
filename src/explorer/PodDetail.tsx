import { Button, Card, Empty, ErrorState, fmtTime, Loading, StatusBadge } from "@/components/ui";
import { DataGrid, StatusDot } from "@/components/display";
import type { KubeContainer, KubeCondition } from "@/api/types";
import { usePodDescription } from "./hooks";
import { podTone } from "./PodsTab";

const containerTone = (c: KubeContainer) => (c.state === "running" && c.ready ? "ok" : c.state === "running" || c.state === "waiting" && !c.state_reason ? "warn" : "bad");

/** Everything about one pod: its containers, what they may use, its conditions and recent events. */
export default function PodDetail({ clusterId, namespace, name, onClose, onLogs }: {
  clusterId: number; namespace: string; name: string; onClose: () => void; onLogs?: () => void;
}) {
  const pod = usePodDescription(clusterId, namespace, name);
  const d = pod.data;
  return (
    <Card title={`Pod ${namespace}/${name}`} action={
      <span className="flex gap-2">{onLogs && <Button variant="outline" onClick={onLogs}>Logs</Button>}<Button variant="outline" onClick={onClose}>Close</Button></span>}>
      {pod.isLoading ? <Loading /> : pod.error || !d ? <ErrorState error={pod.error ?? new Error("Pod not found")} /> : (
        <div className="space-y-5 text-sm">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-4">
            <Fact label="Status"><StatusBadge status={podTone(d.status)} label={d.status} /></Fact>
            <Fact label="Node">{d.node_name || "–"}</Fact>
            <Fact label="Pod IP"><span className="font-mono">{d.pod_ip || "–"}</span></Fact>
            <Fact label="Restarts">{d.restarts}</Fact>
            <Fact label="Owner">{d.owner ?? "–"}</Fact>
            <Fact label="QoS">{d.qos || "–"}</Fact>
            <Fact label="Created">{fmtTime(d.created_at)}</Fact>
          </dl>
          <section aria-label="Containers">
            <h3 className="mb-2 font-medium">Containers</h3>
            <DataGrid rows={d.container_details} rowKey={(c) => `${c.init ? "i" : "c"}/${c.name}`} columns={[
              { header: "Name", mono: true, cell: (c) => `${c.name}${c.init ? " (init)" : ""}` },
              { header: "State", cell: (c) => <StatusDot tone={containerTone(c)} label={c.state_reason ? `${c.state}: ${c.state_reason}` : c.state} /> },
              { header: "Image", mono: true, cell: (c) => c.image },
              { header: "Restarts", cell: (c) => c.restarts + (c.last_exit ? ` (last: ${c.last_exit})` : "") },
              { header: "CPU", mono: true, cell: (c) => `${c.cpu_request || "–"} / ${c.cpu_limit || "–"}` },
              { header: "Memory", mono: true, cell: (c) => `${c.memory_request || "–"} / ${c.memory_limit || "–"}` },
              { header: "Ports", mono: true, cell: (c) => c.ports.join(", ") || "–" },
            ]} />
            <p className="mt-1 text-xs text-slate-500">CPU and memory show request / limit.</p>
          </section>
          <Conditions items={d.conditions} />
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

export function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><dt className="text-xs uppercase tracking-wide text-slate-500">{label}</dt><dd>{children}</dd></div>;
}

export function Conditions({ items }: { items: KubeCondition[] }) {
  if (items.length === 0) return null;
  return (
    <section aria-label="Conditions">
      <h3 className="mb-2 font-medium">Conditions</h3>
      <ul className="flex flex-wrap gap-x-5 gap-y-1">
        {items.map((c) => (
          <li key={c.type} title={c.message || c.reason || ""}>
            <StatusDot tone={c.status === "True" === isGoodWhenTrue(c.type) ? "ok" : "bad"} label={`${c.type}: ${c.status}`} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Most conditions are good when True (Ready); node pressure conditions are good when False. */
const isGoodWhenTrue = (type: string) => !/Pressure$|Unavailable$|^Failure$|Stalled$/.test(type);
