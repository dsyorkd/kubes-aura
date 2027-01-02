import { useState } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useClusters, useDeleteNode, useDeprovisionNode, useProvisionNode, valid, useNode, useNodeGPIO, useWriteGPIO } from "@/api/hooks";
import { useAuth } from "@/auth/AuthContext";
import UnreadableTokenNotice from "@/nodes/UnreadableTokenNotice";
import NodeKpis from "@/nodes/NodeKpis";
import NodeSystem, { OperatingSystemCard } from "@/nodes/system/NodeSystem";
import { NodeMetrics } from "@/observability/LiveMetrics";
import { Button, Card, Empty, ErrorState, Loading, NodeStatusBadge, StatusBadge, fmtBytes, fmtTime } from "@/components/ui";
import { ago } from "@/observability/history";
import { TAB_LABEL, isTab, pickSection, sectionsOf, tabPath, visibleTabs, type Role } from "@/nodes/tabs";
import { confirmDialog } from "@/components/dialogs";

export default function NodeDetail() {
  const id = Number(useParams().id);
  const nav = useNavigate();
  const { can } = useAuth();
  const { tab: tabParam } = useParams();
  const [query] = useSearchParams();
  const node = useNode(id);
  const gpio = useNodeGPIO(id);
  const write = useWriteGPIO(id);
  const del = useDeleteNode();
  const role: Role = can("admin") ? "admin" : can("operator") ? "operator" : "viewer";
  const tabs = visibleTabs(role);
  const tab = isTab(tabParam) ? tabParam : "overview";

  if (!valid(id)) return <ErrorState error={new Error("Invalid node id")} />;
  if (node.isLoading) return <Loading />;
  if (node.error || !node.data) return <ErrorState error={node.error ?? new Error("Node not found")} />;
  const n = node.data;
  // An address that names a tab this person cannot open, or one that does not exist, goes to the Overview.
  if (tabParam && (!isTab(tabParam) || !tabs.includes(tabParam))) return <Navigate to={tabPath(id, "overview")} replace />;
  const section = tab === "overview" ? undefined : pickSection(tab, query.get("s"), role);

  const rows: [string, string][] = [
    ["IP address", n.ip_address], ["MAC", n.mac_address || "–"], ["Role", n.role],
    ["Model", n.model || "–"], ["Architecture", n.architecture || "–"], ["CPU cores", String(n.cpu_cores || "–")],
    ["Memory", fmtBytes(n.memory)], ["OS", n.os_version || "–"], ["Kernel", n.kernel_version || "–"],
    ["Kubernetes", n.kube_version || "–"], ["Last seen", `${ago(n.last_seen)} (${fmtTime(n.last_seen)})`],
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="flex items-center gap-3 text-2xl font-bold">{n.name}<NodeStatusBadge status={n.status} /></h1>
        {can("admin") && (
          <Button variant="danger" disabled={del.isPending}
            onClick={async () => { if (await confirmDialog({ title: "Delete node", message: `Delete node ${n.name}?`, confirmLabel: "Delete", danger: true })) del.mutate(id, { onSuccess: () => nav("/nodes") }); }}>
            Delete
          </Button>
        )}
      </div>
      {del.error && <ErrorState error={del.error} />}
      <UnreadableTokenNotice node={n} />
      {tabs.length > 1 && (
        <nav className="flex flex-wrap gap-1 border-b border-slate-700/60" aria-label="Node sections">
          {tabs.map((k) => (
            <Link key={k} to={tabPath(id, k)} aria-current={tab === k ? "page" : undefined}
              className={`px-3 py-2 text-sm ${tab === k ? "border-b-2 border-indigo-400 text-slate-100" : "text-slate-400 hover:text-slate-200"}`}>{TAB_LABEL[k]}</Link>
          ))}
        </nav>
      )}
      {tab !== "overview" && section ? <NodeSystem key={tab} nodeId={id} sections={sectionsOf(tab, role)} section={section} onSection={(x) => nav(tabPath(id, tab, x))} /> : <>
      <NodeKpis nodeId={id} canSeeAll={can("operator")} agentState={n.agent_state} agentSeenAt={n.agent_seen_at} />
      <Card title="Details">
        <dl className="grid grid-cols-2 gap-4 text-sm md:grid-cols-3">
          {rows.map(([k, v]) => <div key={k}><dt className="text-slate-500">{k}</dt><dd className="font-medium">{v}</dd></div>)}
        </dl>
      </Card>
      {can("operator") && <OperatingSystemCard nodeId={id} />}
      <NodeMetrics nodeId={id} nodeName={n.name} agentState={n.agent_state} agentSeenAt={n.agent_seen_at} />
      {can("operator") && <ClusterAssignment id={id} clusterId={n.cluster_id} />}
      <Card title="GPIO">
        {write.error && <ErrorState error={write.error} />}
        {gpio.isLoading ? <Loading /> : gpio.error ? <ErrorState error={gpio.error} /> :
          (gpio.data?.devices.length ?? 0) === 0 ? <Empty>No GPIO devices configured on this node.</Empty> : (
          <ul className="divide-y dark:divide-slate-800">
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
      </>}
    </div>
  );
}

/** Only mounted for operators so viewers don't poll the cluster list. */
function ClusterAssignment({ id, clusterId }: { id: number; clusterId?: number }) {
  const clusters = useClusters();
  const provision = useProvisionNode();
  const deprovision = useDeprovisionNode();
  const [target, setTarget] = useState("");
  return (
    <Card title="Cluster">
      {provision.error && <ErrorState error={provision.error} />}
      {deprovision.error && <ErrorState error={deprovision.error} />}
      {clusterId ? (
        <div className="flex items-center justify-between text-sm">
          <span>Member of cluster #{clusterId}</span>
          <Button variant="outline" disabled={deprovision.isPending} onClick={() => deprovision.mutate({ id })}>Remove from cluster</Button>
        </div>
      ) : (
        <div className="flex items-center gap-2 text-sm">
          <select aria-label="Cluster" value={target} onChange={(e) => setTarget(e.target.value)}
            className="rounded-md border px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950">
            <option value="">Select a cluster…</option>
            {clusters.data?.clusters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <Button disabled={!target || provision.isPending} onClick={() => provision.mutate({ id, clusterId: Number(target) })}>Add to cluster</Button>
        </div>
      )}
    </Card>
  );
}
