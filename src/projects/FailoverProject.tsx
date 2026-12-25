import { useState } from "react";
import { Link } from "react-router-dom";
import { ExternalLink } from "lucide-react";
import { useClusters, useNodes } from "@/api/hooks";
import type { Cluster, PiNode } from "@/api/types";
import { useAuth } from "@/auth/AuthContext";
import { useApplyManifest, useKubeServices, usePods, useRemoveProjectNamespace, useWorkloads } from "@/explorer/hooks";
import { Button, Card, ErrorState, Field, LinkButton, Loading, StatusBadge, inputClass } from "@/components/ui";
import { deployView } from "./deployState";
import { manifestFor, namespaceFor } from "./k8sdeploy";
import { CLASH_UNAVAILABLE, clashCheck, portClash } from "./ports";
import { failoverAddress, failoverNote, failoverObjects, failoverProblems, linkNodeOf, placement, workerToUnplug } from "./k8sfailover";

const PROJECT = "failover-lab";

/** Build a small web page across a cluster, then unplug a node and watch the copies move. */
export default function FailoverProject() {
  const { can } = useAuth();
  const clustersQ = useClusters();
  const nodesQ = useNodes();
  const [picked, setPicked] = useState<number | null>(null);

  if (clustersQ.isLoading || nodesQ.isLoading) return <Loading />;
  if (clustersQ.error || nodesQ.error) return <ErrorState error={clustersQ.error ?? nodesQ.error} />;
  const nodes = nodesQ.data?.nodes ?? [];
  const usable = (clustersQ.data?.clusters ?? []).filter((c) => c.status === "active" || c.status === "degraded");
  const cluster = usable.find((c) => c.id === (picked ?? usable[0]?.id));
  const members = nodes.filter((n) => cluster && n.cluster_id === cluster.id);

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <Link className="text-sm text-slate-500 hover:underline" to="/projects">← All projects</Link>
        <h1 className="mt-1 text-2xl font-bold">Kubernetes failover lab</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Run a small web page as several copies spread over your nodes, then unplug one node and watch the cluster notice, mark it not ready and start the missing copies somewhere else.
        </p>
      </div>
      {!can("admin") ? (
        <p className="text-sm text-amber-700 dark:text-amber-400">The lab deploys onto a cluster, which needs an admin account.</p>
      ) : usable.length === 0 ? (
        <Card title="First, a cluster with at least three nodes">
          <div className="space-y-3 text-sm">
            <p>The lab needs a running cluster. One control plane and two workers is enough: you unplug a worker, and the others keep serving.</p>
            <LinkButton to="/projects/kubernetes">Build a cluster</LinkButton>
          </div>
        </Card>
      ) : (
        <>
          {usable.length > 1 && (
            <Field label="Cluster">
              <select className={inputClass} value={cluster?.id ?? ""} onChange={(e) => setPicked(Number(e.target.value))}>
                {usable.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
          )}
          {cluster && <Lab cluster={cluster} members={members} />}
        </>
      )}
    </div>
  );
}

function Lab({ cluster, members }: { cluster: Cluster; members: PiNode[] }) {
  const ns = namespaceFor(PROJECT);
  const workloads = useWorkloads(cluster.id, ns);
  const pods = usePods(cluster.id, ns);
  const services = useKubeServices(cluster.id, ns);
  const clusterServices = clashCheck(useKubeServices(cluster.id, ""));
  const apply = useApplyManifest(cluster.id);
  const remove = useRemoveProjectNamespace(cluster.id);
  const [replicas, setReplicas] = useState(String(Math.min(Math.max(members.length, 3), 6)));
  const [port, setPort] = useState("8088");
  const [confirming, setConfirming] = useState(false);

  // Never offer the build while the cluster has not said that nothing is deployed.
  const view = deployView(workloads);
  if (view === "loading" && !apply.isPending && !apply.isSuccess) return <Loading />;
  if (view === "error") return <ErrorState error={workloads.error} />;

  const settings = { project: PROJECT, replicas: Number(replicas), port: Number(port) };
  const clash = portClash(settings.port, "The port", clusterServices.services, ns);
  const problems = [...failoverProblems(settings), ...(clash ? [clash] : [])];
  const deployed = view === "deployed" || apply.isPending || apply.isSuccess;
  const hasWorker = members.some((n) => n.role === "worker");

  if (!deployed && !hasWorker) {
    return (
      <Card title="There is no worker to unplug">
        <div className="space-y-3 text-sm">
          <p>{cluster.name} has {members.length === 1 ? "one node" : "only control plane servers"}. The lab needs a worker to unplug: add one first, then come back.</p>
          <LinkButton variant="outline" to="/nodes/add">Add a node</LinkButton>
        </div>
      </Card>
    );
  }

  if (!deployed) {
    return (
      <Card title="Start the demo">
        <div className="space-y-4 text-sm">
          <p>
            This starts a tiny web page (<code>traefik/whoami</code>) with several copies spread over the {members.length} {members.length === 1 ? "node" : "nodes"} of {cluster.name}.
            Each answer names the copy that served it. The copies leave a lost node after 20 seconds, so the move shows within a minute (Kubernetes normally waits five).
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Copies" hint="At least 2. More copies than nodes is fine."><input className={inputClass} inputMode="numeric" value={replicas} onChange={(e) => setReplicas(e.target.value)} /></Field>
            <Field label="Port" hint="Opened on every node of the cluster."><input className={inputClass} inputMode="numeric" value={port} onChange={(e) => setPort(e.target.value)} /></Field>
          </div>
          {members.length < 3 && <p role="status" className="text-amber-700 dark:text-amber-400">This cluster has {members.length} {members.length === 1 ? "node" : "nodes"}. With fewer than three, losing one leaves little to show.</p>}
          {problems.length > 0 && <ul className="space-y-1 text-amber-800 dark:text-amber-300" role="status">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
          {apply.error && <ErrorState error={apply.error} />}
          {clusterServices.unavailable && <p role="note" className="text-amber-700 dark:text-amber-400">{CLASH_UNAVAILABLE}</p>}
          <Button disabled={problems.length > 0 || clusterServices.waiting || apply.isPending} onClick={() => apply.mutate({ manifest: manifestFor(failoverObjects(settings)), namespace: ns })}>Start the demo</Button>
        </div>
      </Card>
    );
  }

  const wanted = workloads.data?.[0]?.desired ?? Number(replicas);
  const { rows, unplaced } = placement(pods.data ?? [], members);
  const linkNode = linkNodeOf(members);
  const address = failoverAddress(services.data ?? [], linkNode);
  const unplug = workerToUnplug(members, linkNode);

  return (
    <div className="space-y-6">
      <Card title="Where the copies are running">
        <div className="space-y-4 text-sm">
          <p role="status">{failoverNote(rows, unplaced, wanted)}</p>
          <ul className="grid gap-3 sm:grid-cols-2">
            {rows.map((r) => (
              <li key={r.name} className="rounded-md border border-slate-200 p-3 dark:border-slate-800">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{r.name}</span>
                  <StatusBadge status={r.ready ? "ready" : "failed"} label={r.ready ? "ready" : "not ready"} />
                </div>
                <p className="text-xs text-slate-500">{r.address}</p>
                <ul className="mt-2 space-y-1">
                  {r.pods.length === 0 && <li className="text-xs text-slate-500">no copies here</li>}
                  {r.pods.map((p) => <li key={p.name} className="font-mono text-xs">{p.name} · {p.status}</li>)}
                </ul>
              </li>
            ))}
          </ul>
          {unplaced.length > 0 && <p className="text-xs text-slate-500">Not on a node yet: {unplaced.map((p) => p.name).join(", ")}</p>}
          {address && (
            <a className="inline-flex items-center gap-1 text-emerald-600 hover:underline dark:text-emerald-400" href={address} target="_blank" rel="noreferrer">
              Open the page and refresh it: the name changes with the copy that answers <ExternalLink size={14} aria-hidden />
            </a>
          )}
        </div>
      </Card>
      <Card title="The experiment">
        <ol className="list-decimal space-y-2 pl-5 text-sm">
          <li>Open the page and refresh a few times. Different copies answer, on different nodes.</li>
          <li>
            {unplug
              ? <>Unplug the power or network cable of <strong>{unplug.name}</strong> ({unplug.ip_address}). It is a worker, and the page link above goes through {linkNode?.name}, so the link keeps working.</>
              : <>There is no ready worker to unplug right now: bring a worker back, or add one.</>}
          </li>
          <li>After about half a minute the node turns <strong>not ready</strong> here and the cluster shows <strong>degraded</strong>. Its copies are marked lost.</li>
          <li>Twenty seconds later Kubernetes starts replacements on the other nodes. The page keeps answering the whole time, because the other copies never stopped.</li>
          <li>Plug the node back in. It becomes ready again, but Kubernetes does not move copies back by itself: spreading is decided when a copy starts.</li>
        </ol>
      </Card>
      <div className="flex flex-wrap items-center gap-2">
        {!confirming ? (
          <Button variant="outline" onClick={() => setConfirming(true)}>Remove the demo</Button>
        ) : (
          <>
            <span className="text-sm">Delete the demo and its copies?</span>
            <Button variant="danger" disabled={remove.isPending} onClick={() => remove.mutate(ns, { onSuccess: () => { setConfirming(false); apply.reset(); } })}>Delete it</Button>
            <Button variant="outline" onClick={() => setConfirming(false)}>Keep it</Button>
          </>
        )}
        <LinkButton variant="outline" to="/clusters">View cluster</LinkButton>
      </div>
      {remove.error && <ErrorState error={remove.error} />}
    </div>
  );
}
