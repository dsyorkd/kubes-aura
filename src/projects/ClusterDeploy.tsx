import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ExternalLink } from "lucide-react";
import type { Cluster, PiNode } from "@/api/types";
import { useAuth } from "@/auth/AuthContext";
import { useDnsSd } from "@/discovery/hooks";
import { useApplyManifest, useKubeServices, usePods, useRemoveProjectNamespace, useWorkloads } from "@/explorer/hooks";
import { Button, ErrorState, Field, Loading, StatusBadge, inputClass } from "@/components/ui";
import { deployView } from "./deployState";
import { FirstOpenerWarning } from "./FirstOpenerWarning";
import { guardUnload } from "./setupFlag";
import type { Component, Project } from "./catalog";
import { monitoringObjects, monitoringProblems, type MonitoringDeploy } from "./k8smonitoring";
import { afterDnsPortChange, fleetDnsNode, piholeObjects, piholeProblems, type PiholeDeploy } from "./k8spihole";
import { CLASH_UNAVAILABLE, clashCheck, portClash } from "./ports";
import {
  deployProblems, makePassword, manifestFor, namespaceFor, partStatus, setupState, siteAddress, webDbObjects, type PartState, type WebDbDeploy,
} from "./k8sdeploy";

const BADGE: Record<PartState, string> = { waiting: "provisioning", starting: "provisioning", running: "ready", failed: "failed" };
const WEB_PARTS = [
  { app: "mariadb", label: "Database" },
  { app: "wordpress", label: "Web servers" },
];
const PIHOLE_PARTS = [{ app: "pihole", label: "Pi-hole" }];
const COPY = {
  web: { open: "Open the site and finish WordPress setup", password: "Database password.", remove: "Delete the site and its database data?", service: "wordpress" },
  monitoring: { open: "Open Grafana", password: "Grafana admin password.", remove: "Delete Grafana, Prometheus and their history?", service: "grafana" },
  pihole: { open: "Open the Pi-hole admin page", password: "Pi-hole admin password.", remove: "Delete Pi-hole and its settings?", service: "pihole" },
} as const;
const MONITORING_PARTS = [
  { app: "node-exporter", label: "Node exporters (one per node)" },
  { app: "prometheus", label: "Prometheus" },
  { app: "grafana", label: "Grafana" },
];

/** Deploys web + database onto a running cluster and follows it until it works or says why it does not. */
export default function ClusterDeploy({ project, comps, cluster, members }: { project: Project; comps: Component[]; cluster: Cluster; members: PiNode[] }) {
  const ns = namespaceFor(project.id);
  const { can } = useAuth();
  const pihole = project.id === "pihole";
  const monitoring = project.id === "monitoring";
  const copy = COPY[pihole ? "pihole" : monitoring ? "monitoring" : "web"];
  const dbReplica = !monitoring && !pihole && comps.filter((c) => c.role === "database").length > 1;
  const PARTS = pihole ? PIHOLE_PARTS : monitoring ? MONITORING_PARTS : dbReplica ? [WEB_PARTS[0], { app: "dbreplica", label: "Database replica" }, WEB_PARTS[1]] : WEB_PARTS;
  const workloads = useWorkloads(cluster.id, ns);
  const pods = usePods(cluster.id, ns);
  const services = useKubeServices(cluster.id, ns);
  // Every namespace: another project on the cluster may already hold a port this one is about to take.
  const clusterServices = clashCheck(useKubeServices(cluster.id, ""));
  const apply = useApplyManifest(cluster.id);
  const remove = useRemoveProjectNamespace(cluster.id);

  const [form, setForm] = useState({ database: "app", user: "app", webPort: pihole ? "8081" : "8082", dbNode: "", webNode: "", replicaNode: "", grafanaPort: "3000", timezone: "UTC", dnsPort: "5300" });
  const [password, setPassword] = useState<string | null>(null);
  const [adminPassword, setAdminPassword] = useState<string | null>(null); // WordPress administrator, shown once
  const [replPassword] = useState(() => makePassword());
  const [confirming, setConfirming] = useState(false);
  const [dns53, setDns53] = useState(false);
  const dnsSd = useDnsSd();
  // The tick says someone checked these nodes for port 53: it does not carry over to another cluster.
  useEffect(() => setDns53(false), [cluster.id]);
  // The administrator password is shown once and kept nowhere: leaving before it is saved would lock the person out.
  const unsaved = adminPassword !== null;
  useEffect(() => {
    if (!unsaved) return;
    return guardUnload();
  }, [unsaved]);
  const set = (p: Partial<typeof form>) => setForm((f) => ({ ...f, ...p }));

  const webReplicas = Math.max(1, comps.filter((c) => c.role === "web server").length);
  const wl = workloads.data ?? [];
  const deployed = wl.length > 0;
  const statuses = PARTS.map((p) => ({ ...p, ...partStatus(p.app, wl, pods.data ?? []) }));
  const allRunning = statuses.every((s) => s.state === "running");
  const setup = setupState(pods.data ?? []);
  const site = allRunning ? siteAddress(services.data ?? [], members[0]?.ip_address, copy.service) : undefined;

  const settings = (pw: string, admin?: string): WebDbDeploy => ({
    adminPassword: admin,
    project: project.id, webReplicas, database: form.database, user: form.user, password: pw, webPort: Number(form.webPort),
    dbNode: form.dbNode || undefined, webNode: form.webNode || undefined,
    dbReplica, replPassword, replicaNode: form.replicaNode || undefined,
  });
  const monSettings = (pw: string): MonitoringDeploy => ({
    project: project.id, password: pw, grafanaPort: Number(form.grafanaPort),
    grafanaNode: form.webNode || undefined, prometheusNode: form.dbNode || undefined,
  });
  const preview = password ?? makePassword(() => new Uint8Array(20));
  const piSettings = (pw: string): PiholeDeploy => ({ project: project.id, password: pw, timezone: form.timezone, webPort: Number(form.webPort), dnsPort: Number(form.dnsPort), node: form.dbNode || undefined });
  const dnsTaken = fleetDnsNode(dnsSd.data?.runtime.listening, members);
  const clash = (port: number, what: string) => portClash(port, what, clusterServices.services, ns);
  const clashes = (pihole ? [clash(Number(form.webPort), "The admin page port"), clash(Number(form.dnsPort), "The DNS port")] : monitoring ? [clash(Number(form.grafanaPort), "The Grafana port")] : [clash(Number(form.webPort), "The web port")])
    .filter((c): c is string => c !== null);
  const base = pihole ? piholeProblems(piSettings(preview), { taken: dnsTaken, acknowledged: dns53 }) : monitoring ? monitoringProblems(monSettings(preview)) : deployProblems(settings(preview, preview));
  const problems = [...base, ...clashes];

  if (!can("admin")) return <p className="text-sm text-amber-700 dark:text-amber-400">Deploying onto a cluster needs an admin account.</p>;
  // Never show the build form until the cluster has said nothing is deployed: while loading or after an error it
  // would look like an empty cluster, and building would replace the password of a site that is already running.
  const view = deployView(workloads);
  if (view === "loading" && !apply.isPending && !apply.isSuccess) return <Loading />;
  if (view === "error") return <ErrorState error={workloads.error} />;

  function start() {
    const pw = makePassword();
    setPassword(pw);
    const admin = copy.service === "wordpress" ? makePassword() : undefined;
    setAdminPassword(admin ?? null);
    apply.mutate({ manifest: manifestFor(pihole ? piholeObjects(piSettings(pw)) : monitoring ? monitoringObjects(monSettings(pw)) : webDbObjects(settings(pw, admin))), namespace: ns });
  }

  if (!deployed && !apply.isPending && !apply.isSuccess) {
    return (
      <div className="space-y-4">
        {pihole ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Timezone"><input className={inputClass} value={form.timezone} onChange={(e) => set({ timezone: e.target.value })} /></Field>
            <Field label="Admin page port" hint="8081 stays clear of port 80, which K3s keeps."><input className={inputClass} inputMode="numeric" value={form.webPort} onChange={(e) => set({ webPort: e.target.value })} /></Field>
            <Field label="DNS port" hint="K3s opens this port on every node in the cluster. 5300 is safe: it can't clash with a node that already answers DNS on 53 (such as your fleet's own DNS). Choose 53 only if your router needs it.">
              <input className={inputClass} inputMode="numeric" value={form.dnsPort} onChange={(e) => { const next = afterDnsPortChange(e.target.value); set({ dnsPort: next.dnsPort }); setDns53(next.acknowledged); }} />
            </Field>
            <Field label="Pi-hole runs on" hint="Pinning only chooses where Pi-hole itself runs; the DNS port is still opened on every node.">
              <NodeSelect value={form.dbNode} nodes={members} onChange={(dbNode) => set({ dbNode })} />
            </Field>
            {Number(form.dnsPort) === 53 && (
              <div role="alert" className="space-y-2 text-sm text-amber-700 dark:text-amber-400 sm:col-span-2">
                {dnsTaken ? (
                  <p>{dnsTaken.name} already answers DNS on port 53 (the fleet's own DNS). Port 53 can't be used on this cluster: K3s would open it there too and one of them would stop working. Use another port, or another cluster.</p>
                ) : (
                  <>
                    <p>Port 53 is opened on every node of this cluster, so each node's own DNS on 53 would stop answering. Most phones and routers can only use a DNS server on port 53, so it is allowed once you confirm.</p>
                    <p>{dnsSd.isError || !dnsSd.data
                      ? "This page could not check whether the fleet's DNS runs on one of these nodes."
                      : "This page can only see whether the controller's own node answers the fleet's DNS. It can't see what is listening on the other nodes: check each with `ss -lntu | grep ':53 '`."}</p>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={dns53} onChange={(e) => setDns53(e.target.checked)} /> Nothing on these nodes uses port 53: take it on every node.</label>
                  </>
                )}
              </div>
            )}
          </div>
        ) : monitoring ? (
          <>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Grafana port" hint="Grafana listens here on every node of the cluster.">
            <input className={inputClass} inputMode="numeric" value={form.grafanaPort} onChange={(e) => set({ grafanaPort: e.target.value })} />
          </Field>
          <span />
          <Field label="Prometheus runs on" hint="Leave it to Kubernetes, or pin it to one node. It keeps its history on that node's disk.">
            <NodeSelect value={form.dbNode} nodes={members} onChange={(dbNode) => set({ dbNode })} />
          </Field>
          <Field label="Grafana runs on">
            <NodeSelect value={form.webNode} nodes={members} onChange={(webNode) => set({ webNode })} />
          </Field>
        </div>
          </>
        ) : (
          <>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Database name"><input className={inputClass} value={form.database} onChange={(e) => set({ database: e.target.value })} /></Field>
          <Field label="Database user"><input className={inputClass} value={form.user} onChange={(e) => set({ user: e.target.value })} /></Field>
          <Field label="Site port" hint="The cluster's load balancer listens here on every node.">
            <input className={inputClass} inputMode="numeric" value={form.webPort} onChange={(e) => set({ webPort: e.target.value })} />
          </Field>
          <span />
          <Field label="Database runs on" hint="Leave it to Kubernetes, or pin the database to one node.">
            <NodeSelect value={form.dbNode} nodes={members} onChange={(dbNode) => set({ dbNode })} />
          </Field>
          {dbReplica && (
            <Field label="Database replica runs on" hint="Pick a different node from the primary, so one failure cannot take both.">
              <NodeSelect value={form.replicaNode} nodes={members} onChange={(replicaNode) => set({ replicaNode })} />
            </Field>
          )}
          <Field label={`${webReplicas === 1 ? "Web server runs" : "Web servers run"} on`} hint="Pinning puts every copy on that node.">
            <NodeSelect value={form.webNode} nodes={members} onChange={(webNode) => set({ webNode })} />
          </Field>
        </div>
          </>
        )}
        <p className="text-xs text-slate-500">
          {pihole ? (
            <>This creates the namespace <code>{ns}</code> on {cluster.name} with Pi-hole answering DNS on port {form.dnsPort} of every node. Test it with <code>dig -p {form.dnsPort} example.com @&lt;node address&gt;</code>; most routers can only use port 53.</>
          ) : monitoring ? (
            <>This creates the namespace <code>{ns}</code> on {cluster.name} with a node exporter on every node, Prometheus collecting from them, and Grafana with a ready-made "Your nodes" dashboard. Sign in to Grafana as <code>admin</code> with the password shown after you build it.</>
          ) : (
            <>This creates the namespace <code>{ns}</code> on {cluster.name} with a database{dbReplica ? " and a replica that keeps a live copy" : ""} ({webReplicas === 1 ? "one web server" : `${webReplicas} web servers`} behind a load balancer). A password is made for the database and kept in a Kubernetes secret.</>
          )}{" "}
          Images download on first start, so a Pi can take several minutes.
        </p>
        {problems.length > 0 && <ul role="alert" className="list-disc pl-5 text-sm text-amber-700 dark:text-amber-400">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
        {apply.error && <ErrorState error={apply.error} />}
        {clusterServices.unavailable && <p role="note" className="text-sm text-amber-700 dark:text-amber-400">{CLASH_UNAVAILABLE}</p>}
        <Button disabled={problems.length > 0 || clusterServices.waiting} onClick={start}>Build it on {cluster.name}</Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {apply.error && <ErrorState error={apply.error} />}
      <ul className="space-y-2">
        {statuses.map((s) => (
          <li key={s.app} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-800">
            <span>{s.label}: {s.detail}</span><StatusBadge status={BADGE[s.state]} />
          </li>
        ))}
      </ul>
      {statuses.some((s) => s.state === "failed") && (
        <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-300">
          Something is stuck. Open the <Link className="underline" to={`/clusters/${cluster.id}/explore`}>cluster explorer</Link> to read its logs.
        </p>
      )}
      {!allRunning && !statuses.some((s) => s.state === "failed") && <p className="text-sm text-slate-500">Starting. The first time can take a few minutes while images download.</p>}
      {site && copy.service === "wordpress" && setup !== "done" && <FirstOpenerWarning />}
      {copy.service === "wordpress" && setup === "failed" && (
        <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-300">
          The job that finishes WordPress&apos;s setup did not succeed. Open the site and finish the setup yourself right away, or read the job&apos;s log in the cluster explorer.
        </p>
      )}
      {site && (
        <a className="inline-flex items-center gap-1 text-sm text-indigo-600 hover:underline dark:text-indigo-400" href={site} target="_blank" rel="noreferrer">
          {copy.service === "wordpress" && setup === "done" ? "Open the site" : copy.open} <ExternalLink size={14} aria-hidden />
        </a>
      )}
      {copy.service === "wordpress" && setup === "done" && !adminPassword && (
        <p role="note" className="rounded border border-slate-500/40 bg-slate-500/10 p-3 text-sm text-slate-700 dark:text-slate-300">
          WordPress is already set up, with an administrator password that was shown once when it was built. If you did not save it, delete the site and its database data and build again.
        </p>
      )}
      {adminPassword && setup !== "failed" && (
        <div className="space-y-2 rounded-md bg-slate-100 p-3 text-sm dark:bg-slate-800">
          <p>WordPress administrator password. Sign in as <strong>admin</strong>. Write it down: it is shown only here, and stays in a secret on the cluster.</p>
          <p className="select-all font-mono">{adminPassword}</p>
          <Button variant="outline" onClick={() => setAdminPassword(null)}>I have saved it</Button>
        </div>
      )}
      {password && (
        <div className="space-y-2 rounded-md bg-slate-100 p-3 text-sm dark:bg-slate-800">
          <p>{copy.password} Write it down: it is shown only here, and stays in a secret on the cluster.</p>
          <p className="select-all font-mono">{password}</p>
          <Button variant="outline" onClick={() => setPassword(null)}>I have saved it</Button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Link className="text-sm text-indigo-600 underline dark:text-indigo-400" to={`/clusters/${cluster.id}/explore`}>Open in the cluster explorer</Link>
        {!confirming ? (
          <Button variant="outline" onClick={() => setConfirming(true)}>Remove</Button>
        ) : (
          <>
            <span className="text-sm">{copy.remove}</span>
            <Button variant="danger" disabled={remove.isPending} onClick={() => remove.mutate(ns, { onSuccess: () => { setConfirming(false); setPassword(null); setAdminPassword(null); apply.reset(); } })}>Delete everything</Button>
            <Button variant="outline" onClick={() => setConfirming(false)}>Cancel</Button>
          </>
        )}
      </div>
      {remove.error && <ErrorState error={remove.error} />}
    </div>
  );
}

function NodeSelect({ value, nodes, onChange }: { value: string; nodes: PiNode[]; onChange: (v: string) => void }) {
  return (
    <select className={inputClass} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Let Kubernetes choose</option>
      {nodes.map((n) => <option key={n.id} value={n.node_name || n.name}>{n.name}</option>)}
    </select>
  );
}
