import { useState } from "react";
import { useAuth } from "@/auth/AuthContext";
import { Link } from "react-router-dom";
import { useQueries } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { appStatusQuery, useDeployApp, useNodes, useRemoveApp } from "@/api/hooks";
import type { AppStatus, PiNode } from "@/api/types";
import { Button, Card, ErrorState, Field, LinkButton, Loading, StatusBadge, inputClass } from "@/components/ui";
import { usableNodes } from "./catalog";
import { adminUrl, failureHint, formProblems, isPresent, phaseLabel, settingsOf } from "./pihole";
import { clearOnSignOut } from "@/lib/sessionSecrets";
import { GB } from "./format";

const APP = "pihole";


/**
 * The generated password is only ever shown once by the controller, so keep it in memory for this tab until the
 * user has copied it. It is deliberately not written to storage: a reload loses it, and it can be reset on the node.
 */
let freshPassword: { nodeId: number; password: string } | null = null;
clearOnSignOut(() => { freshPassword = null; });
const savedPassword = (nodeId: number): string | null => (freshPassword?.nodeId === nodeId ? freshPassword.password : null);

const describe = (n: PiNode) => `${n.name} · ${n.memory ? `${Math.round(n.memory / GB)} GB` : "? GB"} · ${n.ip_address}`;

/** Make a node your network's DNS server and ad blocker. */
export default function PiholeProject() {
  const { can } = useAuth();
  const nodesQ = useNodes();
  const nodes = usableNodes(nodesQ.data?.nodes ?? []);
  const statuses = useQueries({ queries: nodes.map((n) => appStatusQuery(n.id, APP)) });
  const [retrying, setRetrying] = useState(false);

  if (nodesQ.isLoading) return <Loading />;
  if (nodesQ.error) return <ErrorState error={nodesQ.error} />;

  // Pi-hole lives on at most one node here: the one whose agent says it has it.
  const at = nodes.findIndex((_, i) => isPresent(statuses[i]?.data?.phase));
  const status = at >= 0 ? statuses[at].data : undefined;
  const node = at >= 0 ? nodes[at] : undefined;
  const checking = at < 0 && statuses.some((s) => s.isLoading);

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <Link className="text-sm text-slate-500 hover:underline" to="/projects">← All projects</Link>
        <h1 className="mt-1 text-2xl font-bold">Pi-hole network ad blocker</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Pi-hole answers your network's DNS questions and refuses to answer for known ad and tracker sites. Point your router at it and every device is protected.
        </p>
        <p className="mt-1 text-sm text-slate-500">
          Have a Kubernetes cluster?{" "}
          <Link className="text-emerald-600 hover:underline dark:text-emerald-400" to="/projects/pihole/place">
            Build it there instead
          </Link>
        </p>
      </div>
      {nodes.length === 0 ? (
        <Card>
          <p className="text-sm">You need a node first. It takes one command to add.</p>
          <div className="mt-3">{can("admin") ? <LinkButton to="/nodes/add">Add a node</LinkButton> : <p className="text-sm text-slate-500">Ask an administrator to add one.</p>}</div>
        </Card>
      ) : checking ? (
        <Loading />
      ) : node && status && !(retrying && status.phase === "failed") ? (
        <Installed node={node} status={status} onRetry={() => setRetrying(true)} />
      ) : (
        <Setup nodes={nodes} preferred={node?.id} onStarted={() => setRetrying(false)} />
      )}
    </div>
  );
}

function Setup({ nodes, preferred, onStarted }: { nodes: PiNode[]; preferred?: number; onStarted: () => void }) {
  const deploy = useDeployApp();
  const [nodeId, setNodeId] = useState(preferred ?? nodes[0].id);
  const [timezone, setTimezone] = useState(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  const [webPort, setWebPort] = useState("8081");
  const [password, setPassword] = useState("");
  const form = { nodeId, timezone, webPort, password };
  const problems = formProblems(form);

  function start() {
    deploy.mutate(
      { nodeId, app: APP, settings: settingsOf(form) },
      {
        onSuccess: (r) => {
          freshPassword = r.settings.password ? { nodeId, password: r.settings.password } : null;
          onStarted();
        },
      },
    );
  }

  return (
    <Card title="Set it up">
      <div className="space-y-4">
        <Field label="Which node should be the DNS server?" hint="Give it a fixed address on your router so it never changes.">
          <select className={inputClass} value={nodeId} onChange={(e) => setNodeId(Number(e.target.value))}>
            {nodes.map((n) => <option key={n.id} value={n.id}>{describe(n)}</option>)}
          </select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Timezone"><input className={inputClass} value={timezone} onChange={(e) => setTimezone(e.target.value)} /></Field>
          <Field label="Admin page port" hint="Port 80 stays free for other things (K3s keeps it on cluster nodes). If the node refuses a port, it suggests a free one.">
            <input className={inputClass} inputMode="numeric" value={webPort} onChange={(e) => setWebPort(e.target.value)} />
          </Field>
        </div>
        <Field label="Admin password" hint="Leave blank and we will make a strong one for you.">
          <input className={inputClass} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <p className="text-xs text-slate-500">
          This runs Pi-hole in Docker on that node, and installs Docker first if it is missing. The first time can take a few minutes. Nothing else on the node should already be using port 53.
        </p>
        {problems.length > 0 && <ul role="alert" className="list-disc pl-5 text-sm text-amber-700 dark:text-amber-400">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
        {deploy.error && <ErrorState error={deploy.error} />}
        <Button disabled={problems.length > 0 || deploy.isPending} onClick={start}>{deploy.isPending ? "Starting…" : "Install Pi-hole"}</Button>
      </div>
    </Card>
  );
}

function Installed({ node, status, onRetry }: { node: PiNode; status: AppStatus; onRetry: () => void }) {
  const remove = useRemoveApp();
  const [confirming, setConfirming] = useState(false);
  const [password, setPassword] = useState(() => savedPassword(node.id));
  const url = adminUrl(node.ip_address, status);
  const busy = status.phase === "deploying" || status.phase === "removing";

  function forgetPassword() {
    freshPassword = null;
    setPassword(null);
  }

  return (
    <div className="space-y-4">
      <Card title={`Pi-hole on ${node.name}`} action={<StatusBadge status={status.phase === "running" ? "ready" : status.phase === "failed" ? "failed" : status.phase === "stopped" ? "maintenance" : "provisioning"} />}>
        <div className="space-y-3 text-sm">
          <p>{phaseLabel(status.phase)}{busy && "… this can take a few minutes the first time."}</p>
          {status.phase === "failed" && (
            <div role="alert" className="space-y-2 rounded-md bg-red-50 p-3 text-red-800 dark:bg-red-950/40 dark:text-red-300">
              <p className="font-medium">{failureHint(status.message)}</p>
              {status.message && <p className="break-words font-mono text-xs">{status.message}</p>}
              <Button variant="outline" onClick={onRetry}>Try again</Button>
            </div>
          )}
          {status.phase === "stopped" && <p>The container is stopped. Start it on the node with <code>docker start pihole</code>.</p>}
          {status.phase === "running" && url && (
            <a className="inline-flex items-center gap-1 text-indigo-600 hover:underline dark:text-indigo-400" href={url} target="_blank" rel="noreferrer">
              Open the Pi-hole admin page <ExternalLink size={14} aria-hidden />
            </a>
          )}
        </div>
      </Card>

      {status.phase === "running" && password && (
        <Card title="Your admin password">
          <p className="text-sm">Write this down now. For safety it is shown only here, and is gone once you reload or leave this page.</p>
          <p className="mt-2 select-all rounded-md bg-slate-100 p-3 font-mono text-sm dark:bg-slate-800">{password}</p>
          <div className="mt-3"><Button variant="outline" onClick={forgetPassword}>I have saved it</Button></div>
        </Card>
      )}

      {status.phase === "running" && (
        <Card title="Start using it">
          <ol className="list-decimal space-y-2 pl-5 text-sm">
            <li>In your router's settings, set the DHCP DNS server to <code>{node.ip_address}</code>. Every device then uses Pi-hole when it next renews its lease.</li>
            <li>Or try it on one device first: set that device's DNS server to <code>{node.ip_address}</code>.</li>
            <li>Open the admin page and watch the queries and blocks roll in.</li>
          </ol>
          <p className="mt-3 text-xs text-slate-500">Lost the password? On the node, run <code>docker exec pihole pihole setpassword</code>.</p>
        </Card>
      )}

      {!busy && (
        <Card title="Remove">
          {!confirming ? (
            <Button variant="outline" onClick={() => setConfirming(true)}>Remove Pi-hole</Button>
          ) : (
            <div className="space-y-3 text-sm">
              <p>Remove Pi-hole from {node.name}? Devices still pointed at it will lose DNS until you change them back.</p>
              {remove.error && <ErrorState error={remove.error} />}
              <div className="flex flex-wrap gap-2">
                <Button variant="danger" disabled={remove.isPending} onClick={() => remove.mutate({ nodeId: node.id, app: APP }, { onSuccess: () => { forgetPassword(); setConfirming(false); } })}>Remove, keep my settings</Button>
                <Button variant="danger" disabled={remove.isPending} onClick={() => remove.mutate({ nodeId: node.id, app: APP, purge: true }, { onSuccess: () => { forgetPassword(); setConfirming(false); } })}>Remove and delete everything</Button>
                <Button variant="outline" onClick={() => setConfirming(false)}>Cancel</Button>
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
