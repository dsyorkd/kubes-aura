import { useState } from "react";
import { ScrollText, Trash2 } from "lucide-react";
import type { KubePod } from "@/api/types";
import { useAuth } from "@/auth/AuthContext";
import { Button, Card, Empty, ErrorState, fmtTime, inputClass, Loading, StatusBadge } from "@/components/ui";
import { useDeletePod, usePodLogs, usePods } from "./hooks";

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

  if (pods.isLoading) return <Loading />;
  if (pods.error) return <ErrorState error={pods.error} />;
  const rows = pods.data ?? [];

  return (
    <div className="space-y-6">
      {del.error && <ErrorState error={del.error} />}
      {selected && <Logs key={`${selected.namespace}/${selected.name}`} clusterId={clusterId} pod={selected} onClose={() => setSelected(null)} />}
      <Card>
        {rows.length === 0 ? <Empty>No pods here yet.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-slate-500">
                <tr><th className="py-2 pr-4">Name</th><th className="pr-4">Namespace</th><th className="pr-4">Status</th>
                  <th className="pr-4">Ready</th><th className="pr-4">Restarts</th><th className="pr-4">Node</th><th className="pr-4">Age</th><th /></tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={`${p.namespace}/${p.name}`} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="py-2 pr-4 font-mono">{p.name}</td>
                    <td className="pr-4">{p.namespace}</td>
                    <td className="pr-4"><StatusBadge status={podTone(p.status)} label={p.status} /></td>
                    <td className="pr-4">{p.ready}</td>
                    <td className="pr-4">{p.restarts}</td>
                    <td className="pr-4">{p.node_name || "–"}</td>
                    <td className="pr-4 whitespace-nowrap text-slate-500">{fmtTime(p.created_at)}</td>
                    <td className="whitespace-nowrap text-right">
                      {can("operator") && (
                        <>
                          <Button variant="outline" aria-label={`Logs of ${p.name}`} onClick={() => setSelected(p)}><ScrollText size={14} /> Logs</Button>{" "}
                          <Button variant="outline" aria-label={`Delete ${p.name}`} disabled={del.isPending}
                            onClick={() => { if (confirm(`Delete pod ${p.name}? Its controller will start a new one.`)) del.mutate(p); }}>
                            <Trash2 size={14} />
                          </Button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function Logs({ clusterId, pod, onClose }: { clusterId: number; pod: KubePod; onClose: () => void }) {
  const [container, setContainer] = useState(pod.containers[0] ?? "");
  const [tail, setTail] = useState(200);
  const logs = usePodLogs(clusterId, pod, container, tail);

  return (
    <Card title={`Logs: ${pod.namespace}/${pod.name}`} action={<Button variant="outline" onClick={onClose}>Close</Button>}>
      <div className="mb-3 flex flex-wrap gap-3 text-sm">
        {pod.containers.length > 1 && (
          <label>Container
            <select className={inputClass} value={container} onChange={(e) => setContainer(e.target.value)}>
              {pod.containers.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
        )}
        <label>Lines
          <select className={inputClass} value={tail} onChange={(e) => setTail(Number(e.target.value))}>
            {[100, 200, 500, 1000].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
      </div>
      {logs.isLoading ? <Loading /> : logs.error ? <ErrorState error={logs.error} /> : (
        <pre className="max-h-96 overflow-auto rounded-md bg-slate-950 p-3 text-xs text-slate-100">{logs.data || "(no output)"}</pre>
      )}
    </Card>
  );
}
