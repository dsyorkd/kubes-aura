import { useNavigate, useParams } from "react-router-dom";
import { useDeleteNode, valid, useNode, useNodeGPIO, useWriteGPIO } from "@/api/hooks";
import { useAuth } from "@/auth/AuthContext";
import { Button, Card, Empty, ErrorState, Loading, StatusBadge, fmtBytes, fmtTime } from "@/components/ui";

export default function NodeDetail() {
  const id = Number(useParams().id);
  const nav = useNavigate();
  const { can } = useAuth();
  const node = useNode(id);
  const gpio = useNodeGPIO(id);
  const write = useWriteGPIO(id);
  const del = useDeleteNode();

  if (!valid(id)) return <ErrorState error={new Error("Invalid node id")} />;
  if (node.isLoading) return <Loading />;
  if (node.error || !node.data) return <ErrorState error={node.error ?? new Error("Node not found")} />;
  const n = node.data;

  const rows: [string, string][] = [
    ["IP address", n.ip_address], ["MAC", n.mac_address || "–"], ["Role", n.role],
    ["Model", n.model || "–"], ["Architecture", n.architecture || "–"], ["CPU cores", String(n.cpu_cores || "–")],
    ["Memory", fmtBytes(n.memory)], ["OS", n.os_version || "–"], ["Kernel", n.kernel_version || "–"],
    ["Kubernetes", n.kube_version || "–"], ["Last seen", fmtTime(n.last_seen)],
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="flex items-center gap-3 text-2xl font-bold">{n.name}<StatusBadge status={n.status} /></h1>
        {can("admin") && (
          <Button variant="danger" disabled={del.isPending}
            onClick={() => { if (confirm(`Delete node ${n.name}?`)) del.mutate(id, { onSuccess: () => nav("/nodes") }); }}>
            Delete
          </Button>
        )}
      </div>
      {del.error && <ErrorState error={del.error} />}
      <Card title="Details">
        <dl className="grid grid-cols-2 gap-4 text-sm md:grid-cols-3">
          {rows.map(([k, v]) => <div key={k}><dt className="text-slate-500">{k}</dt><dd className="font-medium">{v}</dd></div>)}
        </dl>
      </Card>
      <Card title="GPIO">
        {write.error && <ErrorState error={write.error} />}
        {gpio.isLoading ? <Loading /> : gpio.error ? <ErrorState error={gpio.error} /> :
          (gpio.data?.devices.length ?? 0) === 0 ? <Empty>No GPIO devices configured on this node.</Empty> : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {gpio.data!.devices.map((d) => (
              <li key={d.id} className="flex items-center justify-between py-2 text-sm">
                <div>
                  <div className="font-medium">{d.name} <span className="text-slate-500">· pin {d.pin_number} · {d.direction}</span></div>
                  <div className="text-slate-500">value {d.value} <StatusBadge status={d.status} /></div>
                </div>
                {d.direction === "output" && can("operator") && (
                  <Button variant="outline" disabled={write.isPending}
                    onClick={() => write.mutate({ id: d.id, value: d.value ? 0 : 1 })}>
                    Turn {d.value ? "off" : "on"}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
