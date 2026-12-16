import { Card, Empty, ErrorState, Loading, StatusBadge } from "@/components/ui";
import { useKubeServices, useWorkloads } from "./hooks";

export default function WorkloadsTab({ clusterId, namespace }: { clusterId: number; namespace: string }) {
  const workloads = useWorkloads(clusterId, namespace);
  const services = useKubeServices(clusterId, namespace);

  return (
    <div className="space-y-6">
      <Card title="Workloads">
        {workloads.isLoading ? <Loading /> : workloads.error ? <ErrorState error={workloads.error} /> : (workloads.data ?? []).length === 0 ? <Empty>Nothing deployed here yet.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-slate-500">
                <tr><th className="py-2 pr-4">Name</th><th className="pr-4">Kind</th><th className="pr-4">Namespace</th><th className="pr-4">Ready</th><th>Images</th></tr>
              </thead>
              <tbody>
                {(workloads.data ?? []).map((w) => (
                  <tr key={`${w.kind}/${w.namespace}/${w.name}`} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="py-2 pr-4 font-mono">{w.name}</td>
                    <td className="pr-4">{w.kind}</td>
                    <td className="pr-4">{w.namespace}</td>
                    <td className="pr-4"><StatusBadge status={w.ready >= w.desired ? "ready" : "pending"} label={`${w.ready}/${w.desired}`} /></td>
                    <td className="font-mono text-xs text-slate-500">{w.images.join(", ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Card title="Services">
        {services.isLoading ? <Loading /> : services.error ? <ErrorState error={services.error} /> : (services.data ?? []).length === 0 ? <Empty>No services.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-slate-500">
                <tr><th className="py-2 pr-4">Name</th><th className="pr-4">Namespace</th><th className="pr-4">Type</th><th className="pr-4">Cluster IP</th><th className="pr-4">External</th><th>Ports</th></tr>
              </thead>
              <tbody>
                {(services.data ?? []).map((s) => (
                  <tr key={`${s.namespace}/${s.name}`} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="py-2 pr-4 font-mono">{s.name}</td>
                    <td className="pr-4">{s.namespace}</td>
                    <td className="pr-4">{s.type}</td>
                    <td className="pr-4 font-mono">{s.cluster_ip || "–"}</td>
                    <td className="pr-4 font-mono">{s.external_ips.join(", ") || "–"}</td>
                    <td className="font-mono">{s.ports.join(", ")}</td>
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
