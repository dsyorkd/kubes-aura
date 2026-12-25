import { useState } from "react";
import { useAuth } from "@/auth/AuthContext";
import { useCIRunner, useDisableCIRunner, useEnableCIRunner } from "@/api/hooks";
import type { PiNode } from "@/api/types";
import { Button, Card, ErrorState, Field, Loading, StatusBadge, inputClass } from "@/components/ui";
import { agentLacksRunner, buildNodeLabel, buildProblems, guardHint, lacksRunnerBuild, plainHttp } from "./buildjobs";

/** Build jobs for the Git server: off until an admin turns them on, on a node of their choice. */
export default function BuildJobs({ nodes, gitNode, gitUrl }: { nodes: PiNode[]; gitNode: PiNode; gitUrl: string }) {
  const { can } = useAuth();
  const [nodeId, setNodeId] = useState(() => (nodes.find((n) => n.id !== gitNode.id) ?? gitNode).id);
  const node = nodes.find((n) => n.id === nodeId) ?? gitNode;
  if (!can("admin")) return null;
  return (
    <Card title="Build jobs">
      <div className="space-y-4 text-sm">
        <p>A build runner runs the Git server's CI jobs. It is <strong>off</strong> until you turn it on, on a node you choose.</p>
        <Notes />
        <Field label="Which node runs the builds?" hint="Use a node that only does builds. If it is the same node as the Git server, a job still cannot reach anything else on it.">
          <select className={inputClass} value={nodeId} onChange={(e) => setNodeId(Number(e.target.value))}>
            {nodes.map((n) => <option key={n.id} value={n.id}>{buildNodeLabel(n)}{n.id === gitNode.id ? " (the Git server)" : ""}</option>)}
          </select>
        </Field>
        <Runner key={node.id} node={node} gitUrl={gitUrl} />
      </div>
    </Card>
  );
}

/** What a person should know before turning builds on. */
function Notes() {
  return (
    <ul className="list-disc space-y-1 pl-5 text-slate-600 dark:text-slate-400">
      <li>The Git server must have CI switched on (the "Allow CI" box when it was set up). If it was started without it, remove the Git server keeping its repositories, then start it again with the box ticked: that gives a new administrator password. Then, for each repository made earlier, turn on Actions in its own settings.</li>
      <li>A job is code somebody pushed. Anyone who can push to a repository this runner serves can run commands in a container on the node, so keep the Git server private and use the node only for builds.</li>
      <li>Jobs run one at a time as an unprivileged user in rootless containers with no extra privileges and fixed limits. Network rules keep them off everything private on the node and your home network, except the Git server.</li>
      <li>Jobs can look up names on your home network: they may ask the node's own name servers (at most three) on port 53 only, and that list is fixed when jobs are turned on. If the node's name servers change later, builds stop until you turn jobs off and on again.</li>
      <li>The runner starts only if a safety check of those rules passes, before every start and every few seconds while it runs.</li>
      <li>Not tried yet on real nodes, on Raspberry Pi OS or on 64-bit ARM nodes. It has only run on a test machine in CI. There is no build runner for 32-bit nodes.</li>
    </ul>
  );
}

function Runner({ node, gitUrl }: { node: PiNode; gitUrl: string }) {
  const q = useCIRunner(node.id);
  if (q.isLoading) return <Loading />;
  if (q.error) {
    return agentLacksRunner(q.error)
      ? <p role="alert" className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-amber-900 dark:text-amber-200">This node's agent is too old for build jobs: update it, or pick another node.</p>
      : <ErrorState error={q.error} />;
  }
  const st = q.data;
  if (!st) return null;
  return st.enabled ? <On node={node} st={st} /> : <Off node={node} gitUrl={gitUrl} problems={st.problems ?? []} />;
}

function Off({ node, gitUrl, problems }: { node: PiNode; gitUrl: string; problems: string[] }) {
  const enable = useEnableCIRunner();
  const [form, setForm] = useState({ gitUrl, token: "", name: "" });
  const set = (p: Partial<typeof form>) => setForm((f) => ({ ...f, ...p }));
  const found = buildProblems({ nodeId: node.id, ...form });
  const noBuild = lacksRunnerBuild(node.architecture);

  function start() {
    const { token, ...rest } = form;
    // The token is held in this form only. It is cleared whether or not the node accepts it, and is never kept.
    enable.mutate({ nodeId: node.id, git_url: rest.gitUrl, token, name: rest.name || undefined }, { onSettled: () => set({ token: "" }) });
  }

  return (
    <div className="space-y-4">
      {noBuild && <p role="alert" className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-amber-900 dark:text-amber-200">This node looks like a 32-bit one ({node.architecture}). There is no build runner for those: pick a 64-bit node.</p>}
      {problems.length > 0 && (
        <div role="alert" className="space-y-1 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-amber-900 dark:text-amber-200">
          <p className="font-medium">This node cannot run build jobs safely yet:</p>
          <ul className="list-disc pl-5">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
        </div>
      )}
      <Field label="Git server address" hint="Where the build node reaches the Git server. A name must have exactly one IPv4 address; an address works best.">
        <input className={inputClass} value={form.gitUrl} placeholder="http://192.168.1.20:3030" onChange={(e) => set({ gitUrl: e.target.value.trim() })} />
      </Field>
      {plainHttp(form.gitUrl) && <p role="note" className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-amber-900 dark:text-amber-200">This address is plain http: the registration token, and what the runner sends the Git server later, cross your network unencrypted. Put the Git server behind https and use its https address if your network is not fully yours.</p>}
      <Field label="Registration token" hint="On the Git server: Site Administration, Actions, Runners, Create new runner. The node uses it once to sign in and keeps no copy; neither does this page.">
        <input className={inputClass} type="password" autoComplete="off" value={form.token} onChange={(e) => set({ token: e.target.value.trim() })} />
      </Field>
      <Field label="Runner name (optional)"><input className={inputClass} value={form.name} placeholder="pi-ci" onChange={(e) => set({ name: e.target.value.trim() })} /></Field>
      {found.length > 0 && form.token !== "" && <ul role="alert" className="list-disc pl-5 text-amber-700 dark:text-amber-400">{found.map((p) => <li key={p}>{p}</li>)}</ul>}
      {enable.error && (agentLacksRunner(enable.error)
        ? <p role="alert" className="text-amber-700 dark:text-amber-400">This node's agent is too old for build jobs: update it, or pick another node.</p>
        : <ErrorState error={enable.error} />)}
      <p className="text-xs text-slate-500">This makes an unprivileged user on the node, loads the network rules, downloads the runner and signs it in. The first time can take a few minutes.</p>
      <Button disabled={found.length > 0 || enable.isPending || noBuild} onClick={start}>{enable.isPending ? "Turning on…" : "Turn build jobs on"}</Button>
    </div>
  );
}

function On({ node, st }: { node: PiNode; st: NonNullable<ReturnType<typeof useCIRunner>["data"]> }) {
  const disable = useDisableCIRunner();
  const [confirming, setConfirming] = useState(false);
  const hint = guardHint(st);
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2"><StatusBadge status={st.running ? "ready" : "pending"} /><span>{st.running ? "The runner is running." : "The runner is not running."}</span></div>
      <p>Runner <code>{st.name}</code> on {node.name}, signed in to <code>{st.git_url}</code>. Version {st.version}.</p>
      {st.name_servers && <p>Jobs may ask these name servers (port 53 only): <code>{st.name_servers}</code>. This list was fixed when jobs were turned on.</p>}
      {(st.warnings ?? []).map((w) => <p key={w} role="note" className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-amber-900 dark:text-amber-200">{w}</p>)}
      {hint && (
        <div role="alert" className="space-y-1 rounded-md bg-red-50 p-3 text-red-800 dark:bg-red-950/40 dark:text-red-300">
          <p className="font-medium">{hint}</p>
          <p>Turn build jobs off and on again after you have looked at why.</p>
        </div>
      )}
      {!confirming ? (
        <Button variant="outline" onClick={() => setConfirming(true)}>Turn build jobs off</Button>
      ) : (
        <div className="space-y-3">
          <p>Stop the runner on {node.name} and take away its sign-in and the network rules? It stays listed on the Git server until you remove it there under Runners. The build user and its home folder stay.</p>
          {disable.error && <ErrorState error={disable.error} />}
          <div className="flex flex-wrap gap-2">
            <Button variant="danger" disabled={disable.isPending} onClick={() => disable.mutate({ nodeId: node.id }, { onSuccess: () => setConfirming(false) })}>Turn off</Button>
            <Button variant="outline" onClick={() => setConfirming(false)}>Cancel</Button>
          </div>
        </div>
      )}
    </div>
  );
}
