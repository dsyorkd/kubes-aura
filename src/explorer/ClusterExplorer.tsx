import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import clsx from "clsx";
import { ArrowLeft, Download, Terminal } from "lucide-react";
import { useCluster, valid } from "@/api/hooks";
import { useAuth } from "@/auth/AuthContext";
import { Button, ErrorState, Loading } from "@/components/ui";
import { desktopBridge, downloadKubeconfig, installKubeconfig, useNamespaces } from "./hooks";
import PodsTab from "./PodsTab";
import WorkloadsTab from "./WorkloadsTab";
import DeployTab from "./DeployTab";
import HelmTab from "./HelmTab";
import ObjectsTab from "./ObjectsTab";
import NodesTab from "./NodesTab";
import EventsTab from "./EventsTab";

type Tab = "pods" | "workloads" | "nodes" | "objects" | "events" | "deploy" | "helm";

/** Browse and deploy to one cluster: pods and logs, workloads and services, manifests and Helm charts. */
export default function ClusterExplorer() {
  const id = Number(useParams().id);
  const cluster = useCluster(id);
  const namespaces = useNamespaces(id);
  const { can } = useAuth();
  const [tab, setTab] = useState<Tab>("pods");
  const [namespace, setNamespace] = useState("");
  const [dlError, setDlError] = useState<unknown>(null);
  const [kubeNote, setKubeNote] = useState<string | null>(null);

  if (!valid(id)) return <ErrorState error={new Error("Invalid cluster id")} />;
  if (cluster.isLoading) return <Loading />;
  if (cluster.error || !cluster.data) return <ErrorState error={cluster.error ?? new Error("Cluster not found")} />;
  const c = cluster.data;

  const tabs: { key: Tab; label: string; show: boolean }[] = [
    { key: "pods", label: "Pods", show: true },
    { key: "workloads", label: "Workloads & services", show: true },
    { key: "nodes", label: "Nodes", show: true },
    { key: "objects", label: "All objects", show: true },
    { key: "events", label: "Events", show: true },
    { key: "deploy", label: "Deploy YAML", show: can("admin") },
    { key: "helm", label: "Helm charts", show: true },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to={`/clusters/${id}`} className="mb-1 inline-flex items-center gap-1 text-sm text-slate-500 hover:underline">
            <ArrowLeft size={14} /> {c.name}
          </Link>
          <h1 className="text-2xl font-bold">Explore {c.name}</h1>
        </div>
        {can("admin") && (
          <div className="flex gap-2">
            {desktopBridge() && (
              <Button variant="outline" onClick={() => {
                setDlError(null);
                installKubeconfig(id, c.name).then(setKubeNote).catch(setDlError);
              }}>
                <Terminal size={16} /> Add to ~/.kube/config
              </Button>
            )}
            <Button variant="outline" onClick={() => downloadKubeconfig(id, c.name).catch(setDlError)}>
              <Download size={16} /> Kubeconfig
            </Button>
          </div>
        )}
      </div>
      {dlError != null && <ErrorState error={dlError} />}
      {kubeNote && <p role="status" className="text-sm text-emerald-400">{kubeNote}</p>}
      {c.status !== "active" && c.status !== "degraded" && (
        <ErrorState error={new Error("This cluster has no running Kubernetes yet. Start Kubernetes on one of its nodes first.")} />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-b dark:border-slate-800">
        <div role="tablist" className="flex gap-1">
          {tabs.filter((t) => t.show).map((t) => (
            <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
              className={clsx("-mb-px border-b-2 px-3 py-2 text-sm font-medium",
                tab === t.key ? "border-cyan-400 text-cyan-300" : "border-transparent text-slate-500 dark:hover:text-slate-200")}>
              {t.label}
            </button>
          ))}
        </div>
        {(tab === "pods" || tab === "workloads" || tab === "objects" || tab === "events") && (
          <label className="mb-1 flex items-center gap-2 text-sm">
            Namespace
            <select value={namespace} onChange={(e) => setNamespace(e.target.value)}
              className="rounded-md border px-2 py-1 dark:border-slate-700 dark:bg-slate-950">
              <option value="">All</option>
              {(namespaces.data ?? []).map((n) => <option key={n.name} value={n.name}>{n.name}</option>)}
            </select>
          </label>
        )}
      </div>

      {tab === "pods" && <PodsTab clusterId={id} namespace={namespace} />}
      {tab === "workloads" && <WorkloadsTab clusterId={id} namespace={namespace} />}
      {tab === "nodes" && <NodesTab clusterId={id} />}
      {tab === "objects" && <ObjectsTab clusterId={id} namespace={namespace} />}
      {tab === "events" && <EventsTab clusterId={id} namespace={namespace} />}
      {tab === "deploy" && <DeployTab clusterId={id} namespaces={(namespaces.data ?? []).map((n) => n.name)} />}
      {tab === "helm" && <HelmTab clusterId={id} />}
    </div>
  );
}
