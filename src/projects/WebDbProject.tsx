import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQueries } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { appStatusQuery, useDeployApp, useNodes, useRemoveApp } from "@/api/hooks";
import type { AppStatus, PiNode } from "@/api/types";
import { Button, Card, ErrorState, Field, LinkButton, Loading, StatusBadge, inputClass } from "@/components/ui";
import { PROJECTS, usableNodes } from "./catalog";
import { verdict } from "./placement";
import { failureHint, isPresent, phaseLabel } from "./pihole";
import { dbSettings, formProblems, nextStep, siteUrl, summary, webSettings, type WebDbForm } from "./webdb";
import { FirstOpenerWarning } from "./FirstOpenerWarning";
import { messageOf, removeInOrder } from "./removeInOrder";
import { clearOnSignOut } from "@/lib/sessionSecrets";

const DB = "mariadb";
const WEB = "wordpress";
const GB = 1024 ** 3;

/**
 * What this tab is in the middle of building, and the database password. The controller shows a generated password
 * only once, so it is kept in memory and deliberately never written to storage: a reload loses it.
 */
let plan: { form: WebDbForm; password: string } | null = null;
let shownPassword: string | null = null;
clearOnSignOut(() => { plan = null; shownPassword = null; });

const PARTS = PROJECTS.find((p) => p.id === "web-db")!.components;
const partFor = (role: string) => PARTS.find((c) => c.role === role)!;
/** A node in a picker, marked with a tick or cross for the part it would run. */
const describe = (n: PiNode, role: string) => `${verdict(partFor(role), n).ok ? "✓" : "✗"} ${n.name} · ${n.memory ? `${Math.round(n.memory / GB * 10) / 10} GB` : "? GB"} · ${n.ip_address}`;
const badge = (s?: AppStatus) => (s?.phase === "running" ? "ready" : s?.phase === "failed" ? "failed" : s?.phase === "stopped" ? "maintenance" : "provisioning");

/** Put a database on one node and a web app on another, and wire them together. */
export default function WebDbProject() {
  const nodesQ = useNodes();
  const nodes = usableNodes(nodesQ.data?.nodes ?? []);
  const dbQs = useQueries({ queries: nodes.map((n) => appStatusQuery(n.id, DB)) });
  const webQs = useQueries({ queries: nodes.map((n) => appStatusQuery(n.id, WEB)) });
  const [, redraw] = useState(0);
  const deploy = useDeployApp();
  const starting = useRef(false);

  const dbAt = nodes.findIndex((_, i) => isPresent(dbQs[i]?.data?.phase));
  const webAt = nodes.findIndex((_, i) => isPresent(webQs[i]?.data?.phase));
  const dbStatus = dbAt >= 0 ? dbQs[dbAt].data : undefined;
  const webStatus = webAt >= 0 ? webQs[webAt].data : undefined;
  const dbNode = dbAt >= 0 ? nodes[dbAt] : undefined;
  const webNode = webAt >= 0 ? nodes[webAt] : undefined;

  // Once the database reports running, start the web app that was asked for.
  const step = nextStep(dbStatus?.phase, webStatus?.phase, plan !== null);
  useEffect(() => {
    if (step !== "deploy-web" || !plan || !dbNode || starting.current) return;
    const p = plan;
    const target = nodes.find((n) => n.id === p.form.webNodeId);
    if (!target) return;
    starting.current = true;
    deploy.mutate(
      { nodeId: target.id, app: WEB, settings: webSettings(p.form, dbNode.ip_address, p.password) },
      { onSettled: () => { plan = null; starting.current = false; redraw((n) => n + 1); } },
    );
  }, [step, dbNode, nodes, deploy]);

  if (nodesQ.isLoading) return <Loading />;
  if (nodesQ.error) return <ErrorState error={nodesQ.error} />;
  const checking = dbAt < 0 && webAt < 0 && [...dbQs, ...webQs].some((q) => q.isLoading);

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <Link className="text-sm text-slate-500 hover:underline" to="/projects">← All projects</Link>
        <h1 className="mt-1 text-2xl font-bold">Web server + database</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          A MariaDB database on one node and a WordPress site on another. The site finds the database across your network, the way most real services are built.
          Have a Kubernetes cluster? <Link className="underline" to="/projects/web-db/place">Build it there instead</Link>.
        </p>
      </div>
      {deploy.error && <ErrorState error={deploy.error} />}
      {nodes.length < 2 && !dbNode && !webNode ? (
        <Card>
          <p className="text-sm">This project uses two nodes, and you have {nodes.length}. Add another to continue.</p>
          <div className="mt-3"><LinkButton to="/nodes/add">Add a node</LinkButton></div>
        </Card>
      ) : checking ? (
        <Loading />
      ) : !dbNode ? (
        <Setup nodes={nodes} onStarted={() => redraw((n) => n + 1)} />
      ) : !webNode && !plan ? (
        <AddWeb nodes={nodes} dbNode={dbNode} onStarted={() => redraw((n) => n + 1)} />
      ) : (
        <Overview dbNode={dbNode} db={dbStatus!} webNode={webNode} web={webStatus} waiting={plan !== null} onChange={() => redraw((n) => n + 1)} />
      )}
    </div>
  );
}

function PortField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Field label="Site port" hint="8082 stays clear of port 80, which K3s keeps for its own web server. If the node refuses a port, it suggests a free one.">
      <input className={inputClass} inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

function Setup({ nodes, onStarted }: { nodes: PiNode[]; onStarted: () => void }) {
  const deploy = useDeployApp();
  const [form, setForm] = useState<WebDbForm>({ dbNodeId: nodes[0]?.id ?? 0, webNodeId: nodes[1]?.id ?? 0, database: "app", user: "app", webPort: "8082" });
  const set = (p: Partial<WebDbForm>) => setForm((f) => ({ ...f, ...p }));
  const problems = formProblems(form);
  for (const [id, role] of [[form.dbNodeId, "database"], [form.webNodeId, "web server"]] as const) {
    const node = nodes.find((n) => n.id === id);
    const v = node && verdict(partFor(role), node);
    if (v && !v.ok) problems.push(v.reason);
  }

  function start() {
    deploy.mutate(
      { nodeId: form.dbNodeId, app: DB, settings: dbSettings(form) },
      {
        onSuccess: (r) => {
          plan = { form, password: r.settings.password ?? "" };
          shownPassword = r.settings.password ?? null;
          onStarted();
        },
      },
    );
  }

  return (
    <Card title="Set it up">
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Database node" hint="Needs 2 GB or more.">
            <select className={inputClass} value={form.dbNodeId} onChange={(e) => set({ dbNodeId: Number(e.target.value) })}>
              {nodes.map((n) => <option key={n.id} value={n.id}>{describe(n, "database")}</option>)}
            </select>
          </Field>
          <Field label="Web server node">
            <select className={inputClass} value={form.webNodeId} onChange={(e) => set({ webNodeId: Number(e.target.value) })}>
              {nodes.map((n) => <option key={n.id} value={n.id}>{describe(n, "web server")}</option>)}
            </select>
          </Field>
          <Field label="Database name"><input className={inputClass} value={form.database} onChange={(e) => set({ database: e.target.value })} /></Field>
          <Field label="Database user"><input className={inputClass} value={form.user} onChange={(e) => set({ user: e.target.value })} /></Field>
          <PortField value={form.webPort} onChange={(webPort) => set({ webPort })} />
        </div>
        <p className="text-xs text-slate-500">
          We start the database first, wait until it is running, then start the web server pointed at it. Both run in Docker and Docker is installed if missing, so the first time can take several minutes. A password for the database is made for you.
        </p>
        {problems.length > 0 && <ul role="alert" className="list-disc pl-5 text-sm text-amber-700 dark:text-amber-400">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
        {deploy.error && <ErrorState error={deploy.error} />}
        <Button disabled={problems.length > 0 || deploy.isPending} onClick={start}>{deploy.isPending ? "Starting…" : "Build it"}</Button>
      </div>
    </Card>
  );
}

/** The database exists but no web app does, for example after a reload or a removed site. */
function AddWeb({ nodes, dbNode, onStarted }: { nodes: PiNode[]; dbNode: PiNode; onStarted: () => void }) {
  const deploy = useDeployApp();
  const others = nodes.filter((n) => n.id !== dbNode.id);
  const [form, setForm] = useState<WebDbForm>({ dbNodeId: dbNode.id, webNodeId: others[0]?.id ?? 0, database: "app", user: "app", webPort: "8082" });
  const [password, setPassword] = useState(shownPassword ?? "");
  const set = (p: Partial<WebDbForm>) => setForm((f) => ({ ...f, ...p }));
  const problems = formProblems(form);
  if (password === "") problems.push("Enter the database password. It was shown once when the database was built.");

  function start() {
    deploy.mutate({ nodeId: form.webNodeId, app: WEB, settings: webSettings(form, dbNode.ip_address, password) }, { onSuccess: onStarted });
  }

  return (
    <Card title={`Add the web server to the database on ${dbNode.name}`}>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Web server node">
            <select className={inputClass} value={form.webNodeId} onChange={(e) => set({ webNodeId: Number(e.target.value) })}>
              {others.map((n) => <option key={n.id} value={n.id}>{describe(n, "web server")}</option>)}
            </select>
          </Field>
          <PortField value={form.webPort} onChange={(webPort) => set({ webPort })} />
          <Field label="Database name"><input className={inputClass} value={form.database} onChange={(e) => set({ database: e.target.value })} /></Field>
          <Field label="Database user"><input className={inputClass} value={form.user} onChange={(e) => set({ user: e.target.value })} /></Field>
        </div>
        <Field label="Database password">
          <input className={inputClass} type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {problems.length > 0 && <ul role="alert" className="list-disc pl-5 text-sm text-amber-700 dark:text-amber-400">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
        {deploy.error && <ErrorState error={deploy.error} />}
        <Button disabled={problems.length > 0 || deploy.isPending} onClick={start}>{deploy.isPending ? "Starting…" : "Add the web server"}</Button>
      </div>
    </Card>
  );
}

function Overview(props: { dbNode: PiNode; db: AppStatus; webNode?: PiNode; web?: AppStatus; waiting: boolean; onChange: () => void }) {
  const { dbNode, db, webNode, web, waiting, onChange } = props;
  const remove = useRemoveApp();
  const [confirming, setConfirming] = useState(false);
  const url = webNode ? siteUrl(webNode.ip_address, web) : undefined;
  const busy = [db.phase, web?.phase].some((p) => p === "deploying" || p === "removing");

  function forget() {
    shownPassword = null;
    onChange();
  }
  const [removeFailure, setRemoveFailure] = useState<string | null>(null);
  async function removeAll(purge: boolean) {
    // The web server first and the database last, one at a time: a database is never removed while its site is still there.
    const jobs = [...(webNode ? [{ nodeId: webNode.id, app: WEB, purge }] : []), { nodeId: dbNode.id, app: DB, purge }];
    plan = null;
    setRemoveFailure(null);
    const res = await removeInOrder(jobs, (j) => remove.mutateAsync(j));
    if (res) setRemoveFailure(`${res.failed.app === DB ? "The database" : "The web server"} could not be removed: ${messageOf(res.error)}.${res.notRun.length > 0 ? " Nothing after it was removed." : ""}`);
    else { forget(); setConfirming(false); }
  }

  return (
    <div className="space-y-4">
      <Card title={summary(db.phase, web?.phase)}>
        <div className="space-y-3 text-sm">
          <div className="flex items-center justify-between gap-3">
            <span>Database on {dbNode.name}: {phaseLabel(db.phase)}</span><StatusBadge status={badge(db)} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <span>{webNode ? `Web server on ${webNode.name}: ${phaseLabel(web?.phase ?? "unspecified")}` : waiting ? "Web server: starts when the database is ready" : "Web server: not installed"}</span>
            {web && <StatusBadge status={badge(web)} />}
          </div>
          {busy && <p className="text-slate-500">This can take a few minutes the first time.</p>}
          {[db, web].map((s) => s?.phase === "failed" && (
            <div key={s.app} role="alert" className="space-y-1 rounded-md bg-red-50 p-3 text-red-800 dark:bg-red-950/40 dark:text-red-300">
              <p className="font-medium">{s.app} failed. {failureHint(s.message)}</p>
              {s.message && <p className="break-words font-mono text-xs">{s.message}</p>}
            </div>
          ))}
          {web?.phase === "running" && url && <FirstOpenerWarning />}
          {web?.phase === "running" && url && (
            <a className="inline-flex items-center gap-1 text-indigo-600 hover:underline dark:text-indigo-400" href={url} target="_blank" rel="noreferrer">
              Open the site and finish WordPress setup <ExternalLink size={14} aria-hidden />
            </a>
          )}
        </div>
      </Card>

      {shownPassword && (
        <Card title="Your database password">
          <p className="text-sm">Write this down now. It is shown only here, and is gone once you reload or leave this page.</p>
          <p className="mt-2 select-all rounded-md bg-slate-100 p-3 font-mono text-sm dark:bg-slate-800">{shownPassword}</p>
          <div className="mt-3"><Button variant="outline" onClick={forget}>I have saved it</Button></div>
        </Card>
      )}

      {web?.phase === "running" && webNode && (
        <Card title="Follow the connection">
          <ol className="list-decimal space-y-2 pl-5 text-sm">
            <li>The site on {webNode.name} reaches the database at <code>{dbNode.ip_address}:3306</code> across your network.</li>
            <li>Open the site, pick a language and create your admin account. WordPress writes it into the database on {dbNode.name}.</li>
            <li>Stop the database with <code>docker stop mariadb</code> on {dbNode.name} and reload the site to see what depends on what. Start it again with <code>docker start mariadb</code>.</li>
          </ol>
        </Card>
      )}

      {!busy && (
        <Card title="Remove">
          {!confirming ? (
            <Button variant="outline" onClick={() => setConfirming(true)}>Remove both</Button>
          ) : (
            <div className="space-y-3 text-sm">
              <p>Remove the web server and the database?</p>
              {removeFailure && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{removeFailure}</p>}
              <div className="flex flex-wrap gap-2">
                <Button variant="danger" disabled={remove.isPending} onClick={() => removeAll(false)}>Remove, keep my data</Button>
                <Button variant="danger" disabled={remove.isPending} onClick={() => removeAll(true)}>Remove and delete everything</Button>
                <Button variant="outline" onClick={() => setConfirming(false)}>Cancel</Button>
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
