import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQueries } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
import { appStatusQuery, useDeployApp, useNodes, useRemoveApp } from "@/api/hooks";
import type { AppStatus, PiNode } from "@/api/types";
import { Button, Card, ErrorState, Field, Loading, StatusBadge, inputClass } from "@/components/ui";
import { clearOnSignOut } from "@/lib/sessionSecrets";
import { KeptSettingsChoice, NeedNode, PasswordOnce } from "./AppParts";
import BuildJobs from "./BuildJobs";
import { defaultGitUrl } from "./buildjobs";
import { usableNodes } from "./catalog";
import { agentLacksApp, appBadge, describeNode } from "./format";
import { GIT_DEFAULTS, failureHint, formProblems, isPresent, phaseLabel, settingsOf, setupUnfinished, sshClone, webUrl, type GitForm } from "./gitserver";
import { makePassword } from "./k8sdeploy";
import { isExistingData } from "./nodeBuild";
import { guardUnload } from "./setupFlag";

const APP = "gitea";
/** What the person must type before the repositories themselves are deleted. */
export const DELETE_WORDS = "delete repositories";

/** The password is shown once and kept in this tab's memory only. */
let fresh: { nodeId: number; password: string; user: string } | null = null;
clearOnSignOut(() => { fresh = null; });
/** Keeps the made password for the page that shows it once. */
export function keepFresh(nodeId: number, user: string, password: string) { fresh = { nodeId, password, user }; }
const savedFor = (nodeId: number) => (fresh?.nodeId === nodeId ? fresh : null);

/** Host your own Git repositories on a node. */
export default function GitProject() {
  const { can } = useAuth();
  const nodesQ = useNodes();
  const nodes = usableNodes(nodesQ.data?.nodes ?? []);
  const statuses = useQueries({ queries: nodes.map((n) => appStatusQuery(n.id, APP)) });
  const [retrying, setRetrying] = useState(false);

  if (nodesQ.isLoading) return <Loading />;
  if (nodesQ.error) return <ErrorState error={nodesQ.error} />;

  const at = nodes.findIndex((_, i) => isPresent(statuses[i]?.data?.phase));
  const status = at >= 0 ? statuses[at].data : undefined;
  const node = at >= 0 ? nodes[at] : undefined;
  const checking = at < 0 && statuses.some((s) => s.isLoading);

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <Link className="text-sm text-slate-500 hover:underline" to="/projects">← All projects</Link>
        <h1 className="mt-1 text-2xl font-bold">Self-hosted Git server</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Keep your repositories on a node you own, with a web page to browse them, issues and pull requests. Nothing can be seen without signing in, and nobody can make an account but you.
        </p>
        <p className="mt-1 text-sm text-slate-500">This starts the Git server on its own, with CI switched off. Once it runs you can turn build jobs on, on a node of your choice.</p>
      </div>
      {nodes.length === 0 ? (
        <NeedNode canAdd={can("admin")} />
      ) : checking ? (
        <Loading />
      ) : node && status && !(retrying && status.phase === "failed") ? (
        <Installed node={node} nodes={nodes} status={status} onRetry={() => setRetrying(true)} />
      ) : (
        <Setup nodes={nodes} preferred={node?.id} onStarted={() => setRetrying(false)} />
      )}
    </div>
  );
}

function Setup({ nodes, preferred, onStarted }: { nodes: PiNode[]; preferred?: number; onStarted: () => void }) {
  const { can } = useAuth();
  const deploy = useDeployApp();
  const [form, setForm] = useState<GitForm>({ nodeId: preferred ?? nodes[0].id, ...GIT_DEFAULTS, siteUrl: "", actions: false });
  const set = (p: Partial<GitForm>) => setForm((f) => ({ ...f, ...p }));
  const problems = formProblems(form);
  const refused = deploy.error !== null && isExistingData(deploy.error);

  function start(choice?: "reuse" | "move_aside") {
    const password = makePassword();
    deploy.mutate(
      { nodeId: form.nodeId, app: APP, settings: settingsOf(form, password, choice) },
      { onSuccess: () => { keepFresh(form.nodeId, form.adminUser, password); onStarted(); } },
    );
  }

  if (!can("admin")) return <p className="text-sm text-amber-700 dark:text-amber-400">Setting up a Git server needs an admin account.</p>;

  return (
    <Card title="Set it up">
      <div className="space-y-4">
        <Field label="Which node holds the repositories?" hint="Everything is stored on this node's disk. Give it a fixed address on your router so clone links never change.">
          <select className={inputClass} value={form.nodeId} onChange={(e) => set({ nodeId: Number(e.target.value) })}>
            {nodes.map((n) => <option key={n.id} value={n.id}>{describeNode(n)}</option>)}
          </select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Web port"><input className={inputClass} inputMode="numeric" value={form.webPort} onChange={(e) => set({ webPort: e.target.value })} /></Field>
          <Field label="Git SSH port" hint="Its own port, so the node's own SSH on 22 stays as it is."><input className={inputClass} inputMode="numeric" value={form.sshPort} onChange={(e) => set({ sshPort: e.target.value })} /></Field>
          <Field label="Your user name"><input className={inputClass} value={form.adminUser} onChange={(e) => set({ adminUser: e.target.value })} /></Field>
          <Field label="Your email address"><input className={inputClass} value={form.adminEmail} onChange={(e) => set({ adminEmail: e.target.value })} /></Field>
        </div>
        <Field label="Site address (optional)" hint="The address people will type, such as http://git.lan:3030/. Clone links use it. Leave empty to use the node's own address and web port; it is set when the server first starts, so change it by removing and starting again.">
          <input className={inputClass} value={form.siteUrl} placeholder="http://git.lan:3030/" onChange={(e) => set({ siteUrl: e.target.value.trim() })} />
        </Field>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={form.actions} onChange={(e) => set({ actions: e.target.checked })} />
          <span>Allow CI (Gitea Actions)<span className="block text-xs text-slate-500">Needed before a build runner can sign in to this server. It is read when the server starts, so to change it later you remove the Git server keeping its repositories and start it again (that gives a new administrator password). Repositories made while it was off need CI turned on in their own settings.</span></span>
        </label>
        <p role="note" className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200">Sign-ins and passwords are not encrypted unless the site address starts with https://. By default this server answers over plain http, so on a network you do not fully trust, put it behind a TLS front and give that https address above.</p>
        <p className="text-xs text-slate-500">This runs Gitea in Docker on that node and installs Docker first if it is missing. The first time can take a few minutes. You get one administrator account with a password made here and shown once; sign-up is off.</p>
        {problems.length > 0 && <ul role="alert" className="list-disc pl-5 text-sm text-amber-700 dark:text-amber-400">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
        {refused ? (
          <KeptSettingsChoice what="repositories and settings" disabled={problems.length > 0 || deploy.isPending} onReuse={() => start("reuse")} onFresh={() => start("move_aside")} />
        ) : (
          <>
            {agentLacksApp(deploy.error, APP) ? (
              <p role="alert" className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200">This node's agent is too old for the Git server: update it, or pick another node.</p>
            ) : deploy.error && <ErrorState error={deploy.error} />}
            <Button disabled={problems.length > 0 || deploy.isPending} onClick={() => start()}>{deploy.isPending ? "Starting…" : "Start the Git server"}</Button>
          </>
        )}
      </div>
    </Card>
  );
}

function Installed({ node, nodes, status, onRetry }: { node: PiNode; nodes: PiNode[]; status: AppStatus; onRetry: () => void }) {
  const { can } = useAuth();
  const remove = useRemoveApp();
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");
  const [saved, setSaved] = useState(() => savedFor(node.id));
  const busy = status.phase === "deploying" || status.phase === "removing";
  const url = webUrl(node.ip_address, status);
  const unsaved = saved !== null && status.phase === "running";
  useEffect(() => {
    if (!unsaved) return;
    return guardUnload();
  }, [unsaved]);
  // A failed start, or a server that runs without its first account finished (setup stopped between the two password
  // steps), has no password worth showing: the one made here may not be the one that works.
  const unfinished = status.phase === "running" && setupUnfinished(status.message);
  useEffect(() => {
    if (status.phase !== "failed" && !unfinished) return;
    fresh = null;
    setSaved(null);
  }, [status.phase, unfinished]);

  const forget = () => { fresh = null; setSaved(null); };
  const done = () => { forget(); setConfirming(false); setTyped(""); };

  return (
    <div className="space-y-4">
      <Card title={`Git server on ${node.name}`} action={<StatusBadge status={appBadge(status)} />}>
        <div className="space-y-3 text-sm">
          <p>{phaseLabel(status.phase)}{busy && "… this can take a few minutes the first time."}</p>
          {unfinished && (
            <div role="alert" className="space-y-1 rounded-md bg-red-50 p-3 text-red-800 dark:bg-red-950/40 dark:text-red-300">
              <p className="font-medium">The server is running but its first account was not finished. No password is shown, because the one made here may not work.</p>
              <p className="break-words font-mono text-xs">{status.message}</p>
              <p>Remove the Git server keeping its repositories and start it again to get a working password.</p>
            </div>
          )}
          {status.message && status.phase !== "failed" && !unfinished && <p className="text-slate-600 dark:text-slate-400">{status.message}</p>}
          {status.phase === "failed" && (
            <div role="alert" className="space-y-2 rounded-md bg-red-50 p-3 text-red-800 dark:bg-red-950/40 dark:text-red-300">
              <p className="font-medium">{failureHint(status.message)}</p>
              {status.message && <p className="break-words font-mono text-xs">{status.message}</p>}
              <Button variant="outline" onClick={onRetry}>Try again</Button>
            </div>
          )}
          {status.phase === "stopped" && <p>The container is stopped. Start it on the node with <code>docker start gitea</code>.</p>}
          {status.phase === "running" && url && (
            <a className="inline-flex items-center gap-1 text-indigo-600 hover:underline dark:text-indigo-400" href={url} target="_blank" rel="noreferrer">
              Open the Git server <ExternalLink size={14} aria-hidden />
            </a>
          )}
        </div>
      </Card>

      {status.phase === "running" && !unfinished && saved && (
        <PasswordOnce title="Your administrator password" user={saved.user} password={saved.password} onSaved={forget}
          note="Write it down before you leave: it is not kept anywhere else." />
      )}

      {status.phase === "running" && (
        <Card title="Use it">
          <ol className="list-decimal space-y-2 pl-5 text-sm">
            <li>Open the web page and sign in. Add your SSH key under Settings, then SSH keys.</li>
            <li>Make a repository, then clone it: <code>{sshClone(node.ip_address, saved?.user ?? "<user>", "<repo>", status) ?? "git clone <address shown on the repository page>"}</code></li>
            <li>Over HTTP the clone address is on each repository's page, and asks for your user name and password.</li>
          </ol>
          <p className="mt-3 text-sm">Lost the password? Remove the Git server keeping its repositories, then start it again: you get a new password and the repositories stay.</p>
          <p className="mt-2 text-xs text-slate-500">Anyone who can reach this node on your network can try to sign in, so keep the password private. CI is off until you turn build jobs on, below.</p>
        </Card>
      )}

      {status.phase === "running" && !unfinished && <BuildJobs nodes={nodes} gitNode={node} gitUrl={defaultGitUrl(url)} />}

      {!busy && can("admin") && (
        <Card title="Remove">
          {!confirming ? (
            <Button variant="outline" onClick={() => setConfirming(true)}>Remove the Git server</Button>
          ) : (
            <div className="space-y-3 text-sm">
              <p>Stop the Git server on {node.name}? <strong>Your repositories stay on the node</strong>, and starting it again over them gives you a new password.</p>
              {remove.error && <ErrorState error={remove.error} />}
              <div className="flex flex-wrap gap-2">
                <Button variant="danger" disabled={remove.isPending} onClick={() => remove.mutate({ nodeId: node.id, app: APP }, { onSuccess: done })}>Remove, keep the repositories</Button>
                <Button variant="outline" onClick={() => setConfirming(false)}>Cancel</Button>
              </div>
              <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                <p className="text-red-700 dark:text-red-400">To delete the repositories as well, type <code>{DELETE_WORDS}</code>. This cannot be undone.</p>
                <input className={inputClass} aria-label="Type the words to delete the repositories" value={typed} onChange={(e) => setTyped(e.target.value)} />
                <Button variant="danger" disabled={remove.isPending || typed !== DELETE_WORDS} onClick={() => remove.mutate({ nodeId: node.id, app: APP, purge: true }, { onSuccess: done })}>Remove and delete the repositories</Button>
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
