import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQueries } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthContext";
import { appStatusQuery, useDeployApp, useNodes, useRemoveApp } from "@/api/hooks";
import type { AppStatus, PiNode } from "@/api/types";
import { Button, Card, ErrorState, Field, LinkButton, Loading, StatusBadge, inputClass } from "@/components/ui";
import { clearOnSignOut } from "@/lib/sessionSecrets";
import { usableNodes } from "./catalog";
import { agentLacksApp, appBadge, describeNode } from "./format";
import { DEFAULT_FOLDER, failureHint, formProblems, isPresent, phaseLabel, settingsOf, shareAddress, smbPort, type FileServerForm } from "./fileserver";
import { makePassword } from "./k8sdeploy";
import { isExistingData } from "./nodeBuild";
import { guardUnload } from "./setupFlag";

const APP = "fileserver";

/** What the page remembers, in this tab only: the password is shown once and written nowhere. */
let fresh: { nodeId: number; password: string; folder: string; user: string; share: string } | null = null;
clearOnSignOut(() => { fresh = null; });
const savedFor = (nodeId: number) => (fresh?.nodeId === nodeId ? fresh : null);

/** Share a folder on a node with the whole house. */
export default function FileServerProject() {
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
        <h1 className="mt-1 text-2xl font-bold">Media and file server</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Share one folder from a node over the network, so Macs, Windows PCs and phones can use it like a drive. It needs a password, and nothing else on the node is visible through it.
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
  const { can } = useAuth();
  const deploy = useDeployApp();
  const [form, setForm] = useState<FileServerForm>({ nodeId: preferred ?? nodes[0].id, folder: "", share: "files", user: "share", readOnly: false });
  const set = (p: Partial<FileServerForm>) => setForm((f) => ({ ...f, ...p }));
  const problems = formProblems(form);
  const refused = deploy.error !== null && isExistingData(deploy.error);

  function start(choice?: "reuse" | "move_aside") {
    const password = makePassword();
    deploy.mutate(
      { nodeId: form.nodeId, app: APP, settings: settingsOf(form, password, choice) },
      {
        onSuccess: () => {
          fresh = { nodeId: form.nodeId, password, folder: form.folder || DEFAULT_FOLDER, user: form.user, share: form.share };
          onStarted();
        },
      },
    );
  }

  if (!can("admin")) return <p className="text-sm text-amber-700 dark:text-amber-400">Setting up a file server needs an admin account.</p>;

  return (
    <Card title="Set it up">
      <div className="space-y-4">
        <Field label="Which node has the disk?" hint="The node shares a folder on itself. Plug the disk in and mount it first if you want the files on it.">
          <select className={inputClass} value={form.nodeId} onChange={(e) => set({ nodeId: Number(e.target.value) })}>
            {nodes.map((n) => <option key={n.id} value={n.id}>{describeNode(n)}</option>)}
          </select>
        </Field>
        <Field label="Folder to share" hint={`Leave empty to use ${DEFAULT_FOLDER}. Or give the full path of a folder that already exists under /srv, /mnt or /media. Only this folder is shared, never anything else on the node.`}>
          <input className={inputClass} value={form.folder} placeholder="/mnt/disk/media" onChange={(e) => set({ folder: e.target.value.trim() })} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Share name" hint="What it is called when you connect."><input className={inputClass} value={form.share} onChange={(e) => set({ share: e.target.value })} /></Field>
          <Field label="User name" hint="You sign in with this and a password we make."><input className={inputClass} value={form.user} onChange={(e) => set({ user: e.target.value })} /></Field>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.readOnly} onChange={(e) => set({ readOnly: e.target.checked })} /> Read-only: people can open files but not change them.</label>
        <p className="text-xs text-slate-500">There is no guest access. This runs Samba in Docker on that node, and installs Docker first if it is missing. The first time can take a few minutes. Removing it later never deletes your files.</p>
        {problems.length > 0 && <ul role="alert" className="list-disc pl-5 text-sm text-amber-700 dark:text-amber-400">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
        {refused ? (
          <div role="alert" className="space-y-3 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200">
            <p className="font-medium">This node still has settings from an earlier file server.</p>
            <p>Your files are not touched either way. Reusing the settings keeps them as they are; moving them aside keeps a copy on the node and starts clean. Either way you get a new password.</p>
            <div className="flex flex-wrap gap-2">
              <Button disabled={problems.length > 0 || deploy.isPending} onClick={() => start("reuse")}>Reuse the settings</Button>
              <Button variant="outline" disabled={problems.length > 0 || deploy.isPending} onClick={() => start("move_aside")}>Move them aside and start clean</Button>
            </div>
          </div>
        ) : (
          <>
            {agentLacksApp(deploy.error, APP) ? (
              <p role="alert" className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200">This node's agent is too old for the file server: update it, or pick another node.</p>
            ) : deploy.error && <ErrorState error={deploy.error} />}
            <Button disabled={problems.length > 0 || deploy.isPending} onClick={() => start()}>{deploy.isPending ? "Starting…" : "Start the file server"}</Button>
          </>
        )}
      </div>
    </Card>
  );
}

function Installed({ node, status, onRetry }: { node: PiNode; status: AppStatus; onRetry: () => void }) {
  const { can } = useAuth();
  const remove = useRemoveApp();
  const [confirming, setConfirming] = useState(false);
  const [saved, setSaved] = useState(() => savedFor(node.id));
  const busy = status.phase === "deploying" || status.phase === "removing";
  const port = smbPort(status);
  // The password is shown once and kept nowhere: leaving before it is written down would lock the person out.
  const unsaved = saved !== null && status.phase === "running";
  useGuard(unsaved);
  // A deploy that failed has no server to open: the remembered password must never be shown for a later one.
  useEffect(() => {
    if (status.phase !== "failed") return;
    fresh = null;
    setSaved(null);
  }, [status.phase]);

  function forget() {
    fresh = null;
    setSaved(null);
  }
  const done = () => { forget(); setConfirming(false); };

  return (
    <div className="space-y-4">
      <Card title={`File server on ${node.name}`} action={<StatusBadge status={appBadge(status)} />}>
        <div className="space-y-3 text-sm">
          <p>{phaseLabel(status.phase)}{busy && "… this can take a few minutes the first time."}</p>
          {status.phase === "failed" && (
            <div role="alert" className="space-y-2 rounded-md bg-red-50 p-3 text-red-800 dark:bg-red-950/40 dark:text-red-300">
              <p className="font-medium">{failureHint(status.message)}</p>
              {status.message && <p className="break-words font-mono text-xs">{status.message}</p>}
              <Button variant="outline" onClick={onRetry}>Try again</Button>
            </div>
          )}
          {status.phase === "stopped" && <p>The container is stopped. Start it on the node with <code>docker start fileserver</code>.</p>}
        </div>
      </Card>

      {status.phase === "running" && saved && (
        <Card title="Your password">
          <p className="text-sm">Write this down now. For safety it is shown only here, and is gone once you reload or leave this page.</p>
          <p className="mt-2 text-sm">User: <code>{saved.user}</code></p>
          <p className="mt-2 select-all rounded-md bg-slate-100 p-3 font-mono text-sm dark:bg-slate-800">{saved.password}</p>
          <div className="mt-3"><Button variant="outline" onClick={forget}>I have saved it</Button></div>
        </Card>
      )}

      {status.phase === "running" && (
        <Card title="Connect to it">
          <ul className="list-disc space-y-2 pl-5 text-sm">
            <li>On a Mac: Finder, Go, Connect to Server, then <code>{shareAddress(node.ip_address, saved?.share ?? "<share name>", "mac")}</code></li>
            <li>On Windows: File Explorer, then <code>{shareAddress(node.ip_address, saved?.share ?? "<share name>", "windows")}</code> in the address bar</li>
            {port !== undefined && port !== 445 && <li>This share listens on port {port}, not the usual 445. Some systems cannot connect to another port.</li>}
          </ul>
          <p className="mt-3 text-sm">Lost the password? Remove the file server keeping its settings, then start it again: you get a new password and your files stay.</p>
          <p className="mt-2 text-xs text-slate-500">Anyone who can reach this node on your network can try to sign in, so keep the password private.</p>
        </Card>
      )}

      {!busy && can("admin") && (
        <Card title="Remove">
          {!confirming ? (
            <Button variant="outline" onClick={() => setConfirming(true)}>Remove the file server</Button>
          ) : (
            <div className="space-y-3 text-sm">
              <p>Stop sharing from {node.name}? <strong>Your files stay where they are{saved ? `, in ${saved.folder}` : ""}</strong>: removing only stops the sharing and (if you choose) clears its settings.</p>
              {remove.error && <ErrorState error={remove.error} />}
              <div className="flex flex-wrap gap-2">
                <Button variant="danger" disabled={remove.isPending} onClick={() => remove.mutate({ nodeId: node.id, app: APP }, { onSuccess: done })}>Remove, keep the settings</Button>
                <Button variant="danger" disabled={remove.isPending} onClick={() => remove.mutate({ nodeId: node.id, app: APP, purge: true }, { onSuccess: done })}>Remove and clear the settings</Button>
                <Button variant="outline" onClick={() => setConfirming(false)}>Cancel</Button>
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

function useGuard(active: boolean) {
  useEffect(() => {
    if (!active) return;
    return guardUnload();
  }, [active]);
}
