import { useEffect, useRef, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { appStatusQuery, useDeployApp, useRemoveApp } from "@/api/hooks";
import type { PiNode } from "@/api/types";
import { appBadge } from "./format";
import { useAuth } from "@/auth/AuthContext";
import { Button, Field, StatusBadge, inputClass } from "@/components/ui";
import { makePassword } from "./k8sdeploy";
import {
  APPS_OF, buildProblems, isExistingData, kindOf, labelOfApp, monitoringBuildProblems, monitoringParts, nextStep, nodesTouched, partsFrom, removalOrder, limitDropped, settingsFor, siteUrl, withoutBindAddress, withoutMemoryLimit, withoutSetupSettings,
  withDataChoice, type BuildSettings, type NodePart, type PartApp, type Phases,
} from "./nodeBuild";
import { usableNodes } from "./catalog";
import { NODE_DASHBOARD } from "./k8smonitoring";
import { failureHint, isPresent, phaseLabel } from "./pihole";
import type { NodePlan } from "./placement";
import { buildOf, stopWaiting } from "./buildState";
import { watchState } from "./deployState";
import { ExistingDataChoice } from "./ExistingDataChoice";
import { FirstOpenerWarning } from "./FirstOpenerWarning";
import { AddWebServer } from "./AddWebServer";
import { clearSetupHanded, dropAdminHandover, guardUnload, markSetupHanded, setupWasHanded } from "./setupFlag";
import { messageOf, removeInOrder } from "./removeInOrder";


/**
 * What this tab is in the middle of building. The password is kept in memory only: the controller never stores it,
 * so a reload loses it, and the parts already on the nodes are then shown as they are.
 */
/** Nodes whose agent refused the bind_address setting, so their app listens on every interface until the agent is updated. */
const olderAgents = new Set<string>();

/** Builds Web + Database (+ Load balancer) across the chosen nodes, one step at a time, and follows it to the end. */
export default function NodeDeploy({ plan, nodes, projectId }: { plan: NodePlan; nodes: PiNode[]; projectId: string }) {
  const kind = kindOf(projectId);
  const build = buildOf(projectId);
  const { pending, shownPassword, shownAdminPassword } = build;
  const APPS: PartApp[] = APPS_OF[kind];
  const monitoring = kind === "monitoring";
  const { can } = useAuth();
  const deploy = useDeployApp();
  const remove = useRemoveApp();
  const [, redraw] = useState(0);
  const [form, setForm] = useState({ database: "app", user: "app", webPort: "8082", lbPort: "8085", exporterPort: "19100", promPort: "9090", grafanaPort: "3000", reach: "auto" as "auto" | "all", memoryLimit: "" });
  const [confirming, setConfirming] = useState(false);
  const [failures, setFailures] = useState<string[]>([]); // every deploy or removal that failed, not just the last
  const addProblem = (m: string) => setFailures((l) => (l.includes(m) ? l : [...l, m]));
  const [skip, setSkip] = useState<Set<number>>(new Set()); // nodes the user left out of monitoring
  const toggleSkip = (id: number) => setSkip((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  const requested = useRef(new Set<string>());
  const set = (p: Partial<typeof form>) => setForm((f) => ({ ...f, ...p }));

  // Watch every node for every app, so the page still tells the truth after a reload or a different choice of nodes.
  const pairs = nodes.flatMap((n) => APPS.map((app) => ({ n, app })));
  const queries = useQueries({ queries: pairs.map(({ n, app }) => appStatusQuery(n.id, app)) });
  const statusOf = (n: PiNode, app: PartApp) => queries[pairs.findIndex((p) => p.n.id === n.id && p.app === app)]?.data;

  const queryOf = (n: PiNode, app: PartApp) => queries[pairs.findIndex((p) => p.n.id === n.id && p.app === app)];
  const watch = watchState(nodes.map((n) => ({ name: n.name, asked: APPS.map((app) => queryOf(n, app)).filter((q) => q !== undefined) })));
  const found: NodePart[] = pairs.flatMap(({ n, app }, i) => (isPresent(queries[i]?.data?.phase) ? [{ key: `${app}-${n.id}`, app, label: labelOfApp(app).toLowerCase(), node: n }] : []));
  const wanted = monitoring ? monitoringParts(plan.placed, usableNodes(nodes), skip) : partsFrom(plan.placed);
  const parts = pending?.parts ?? (found.length > 0 ? found : wanted.parts);
  const phases: Phases = Object.fromEntries(parts.map((p) => [p.key, statusOf(p.node, p.app)?.phase ?? "unknown"]));

  // Drive the build: each time what the nodes report changes, start whatever is now ready.
  const step = pending ? nextStep(pending.parts, phases) : null;
  useEffect(() => {
    if (!pending || step?.kind !== "deploy") return;
    for (const part of step.parts) {
      if (requested.current.has(part.key)) continue;
      requested.current.add(part.key);
      const settings = withDataChoice(settingsFor(part, pending.parts, pending.settings), build.refused.has(part.key) ? build.dataChoice : null);
      const named = (e: unknown) => addProblem(`${part.label} on ${part.node.name} could not be started: ${messageOf(e)}`);
      deploy.mutateAsync({ nodeId: part.node.id, app: part.app, settings }).catch((error) => {
        if (isExistingData(error)) { // the node has old data: wait for the person's choice, then send this part again
          build.refused.add(part.key);
          build.dataChoice = null;
          redraw((n) => n + 1);
          return;
        }
        const noSetup = withoutSetupSettings(settings, error); // an agent from before WordPress setup was finished on deploy
        if (noSetup) {
          // Nothing was handed over, so the password shown would belong to no administrator: forget it.
          dropAdminHandover(build, projectId);
          redraw((n) => n + 1);
          return deploy.mutateAsync({ nodeId: part.node.id, app: part.app, settings: noSetup }).catch(named);
        }
        const uncapped = withoutMemoryLimit(settings, error); // an agent from before memory limits: deploy without one
        if (uncapped) {
          limitDropped.add(part.node.name);
          redraw((n) => n + 1);
          return deploy.mutateAsync({ nodeId: part.node.id, app: part.app, settings: uncapped }).catch((again) => {
            const olderToo = withoutBindAddress(uncapped, again); // such an agent may also predate bind_address
            if (!olderToo) return named(again);
            olderAgents.add(part.node.name);
            redraw((n) => n + 1);
            return deploy.mutateAsync({ nodeId: part.node.id, app: part.app, settings: olderToo }).catch(named);
          });
        }
        const older = withoutBindAddress(settings, error); // an agent from before the bind_address setting
        if (!older) return named(error);
        olderAgents.add(part.node.name);
        redraw((n) => n + 1);
        return deploy.mutateAsync({ nodeId: part.node.id, app: part.app, settings: older }).catch(named);
      });
    }
  }, [step, deploy, pending, build, projectId]);
  // The administrator password is shown once and kept nowhere: leaving before it is saved would lock the person out.
  const unsaved = shownAdminPassword !== null;
  useEffect(() => {
    if (!unsaved) return;
    return guardUnload();
  }, [unsaved]);
  useEffect(() => {
    if (step?.kind === "done") { build.pending = null; redraw((n) => n + 1); }
  }, [step, build]);

  if (!can("operator")) return <p className="text-sm dark:text-amber-400">Building onto nodes needs an operator account.</p>;
  if (wanted.problem && found.length === 0 && !pending) return <p className="text-sm text-slate-500">{wanted.problem}</p>;

  const settings: BuildSettings = { ...form, password: shownPassword ?? "placeholder1", replPassword: "placeholder1" };
  const watched = wanted.parts.filter((p) => p.app === "nodeexporter").length;
  const hasLb = wanted.parts.some((p) => p.app === "loadbalancer");
  const problems = monitoring ? [...monitoringBuildProblems(settings), ...(watched === 0 ? ["Pick at least one node to watch."] : [])] : buildProblems(settings, hasLb);
  const touched = nodesTouched(wanted.parts);

  function start() {
    const password = makePassword();
    const replPassword = makePassword();
    build.shownPassword = password;
    const adminPassword = kind === "web" ? makePassword() : null;
    build.shownAdminPassword = adminPassword;
    build.setupDone = adminPassword !== null;
    if (adminPassword) markSetupHanded(projectId); else clearSetupHanded(projectId);
    requested.current = new Set();
    olderAgents.clear();
    limitDropped.clear();
    build.refused = new Set();
    build.dataChoice = null;
    setFailures([]);
    build.pending = { parts: wanted.parts, settings: { ...form, password, replPassword, adminPassword: adminPassword ?? undefined, dashboard: monitoring ? JSON.stringify(NODE_DASHBOARD) : undefined } };
    redraw((n) => n + 1);
  }
  function chooseData(choice: "reuse" | "move_aside", password?: string) {
    if (choice === "reuse" && password && build.pending) {
      // The data opens only with its own password, so the whole build uses it (the web servers need it too).
      build.pending = { ...build.pending, settings: { ...build.pending.settings, password } };
      build.shownPassword = null;
      // Reused data already has its administrator, so WordPress's setup is not ours to finish.
      build.shownAdminPassword = null;
      build.setupDone = false;
      clearSetupHanded(projectId);
      build.pending = { ...build.pending, settings: { ...build.pending.settings, adminPassword: undefined } };
    }
    build.dataChoice = choice;
    build.refused.forEach((key) => requested.current.delete(key));
    redraw((n) => n + 1);
  }
  async function removeAll(purge: boolean) {
    build.pending = null;
    setFailures([]);
    const jobs = removalOrder(found); // the front door first, then the web servers, the database last, one at a time
    const res = await removeInOrder(jobs, (p) => remove.mutateAsync({ nodeId: p.node.id, app: p.app, purge }));
    if (res) addProblem(`${res.failed.label} on ${res.failed.node.name} could not be removed: ${messageOf(res.error)}.${res.notRun.length > 0 ? " Nothing after it was removed." : ""}`);
    else { build.shownPassword = null; build.shownAdminPassword = null; build.setupDone = false; clearSetupHanded(projectId); setConfirming(false); }
    redraw((n) => n + 1);
  }

  if (!pending && found.length === 0 && watch.loading.length > 0) {
    // An existing database on a node nobody has asked yet would be missed, so the form waits for every node.
    return <p className="text-sm text-slate-500">Checking {watch.loading.join(", ")} for parts of this project that are already there…</p>;
  }
  if (!pending && found.length === 0) {
    return (
      <div className="space-y-4">
        {watch.unreachable.length > 0 && (
          <p role="alert" className="rounded border border-amber-500/40 bg-amber-500/10 p-3 text-sm dark:text-amber-300">
            Could not check {watch.unreachable.map((u) => `${u.name} (${u.message})`).join(", ")}. A part of this project already running there would not be seen.
          </p>
        )}
        {monitoring ? (
          <>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Grafana port"><input className={inputClass} inputMode="numeric" value={form.grafanaPort} onChange={(e) => set({ grafanaPort: e.target.value })} /></Field>
          <Field label="Prometheus port"><input className={inputClass} inputMode="numeric" value={form.promPort} onChange={(e) => set({ promPort: e.target.value })} /></Field>
          <Field label="Node exporter port" hint="19100 stays clear of 9100, which other tools like to use."><input className={inputClass} inputMode="numeric" value={form.exporterPort} onChange={(e) => set({ exporterPort: e.target.value })} /></Field>
          <Field label="Who can reach them" hint={form.reach === "all" ? "Every network a node is on can read the node exporter and Prometheus, which have no login." : "A node with an up-to-date agent listens on its own address only, not on VPNs or other network cards. A node whose agent is older listens on every interface until it is updated (the build says so and carries on). The node exporter and Prometheus have no login."}>
            <select className={inputClass} value={form.reach} onChange={(e) => set({ reach: e.target.value as "auto" | "all" })}>
              <option value="auto">The node's own address (recommended)</option>
              <option value="all">Every network interface</option>
            </select>
          </Field>
        </div>
          </>
        ) : (
          <>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Database name"><input className={inputClass} value={form.database} onChange={(e) => set({ database: e.target.value })} /></Field>
          <Field label="Database user"><input className={inputClass} value={form.user} onChange={(e) => set({ user: e.target.value })} /></Field>
          <Field label="Web server port" hint="8082 stays clear of port 80, which K3s keeps."><input className={inputClass} inputMode="numeric" value={form.webPort} onChange={(e) => set({ webPort: e.target.value })} /></Field>
          {hasLb && <Field label="Load balancer port" hint="The address visitors use."><input className={inputClass} inputMode="numeric" value={form.lbPort} onChange={(e) => set({ lbPort: e.target.value })} /></Field>}
        </div>
          </>
        )}
        <Field label="Memory limit for each app (optional)" hint="Leave empty and each node caps its apps at a share of its own memory. Type 512m or 2g to choose, or none for no limit. Apps that are already running are not changed.">
          <input className={inputClass} value={form.memoryLimit} placeholder="automatic" onChange={(e) => set({ memoryLimit: e.target.value })} />
        </Field>
        {touched.map((n) => ({ n, note: APPS.map((app) => statusOf(n, app)?.memory_limit_note).find((m) => m) })).filter((x) => x.note).map(({ n, note }) => (
          <p key={n.id} role="note" className="rounded border border-amber-500/40 bg-amber-500/10 p-3 text-sm dark:text-amber-300"><strong>{n.name}:</strong> {note}</p>
        ))}
        {monitoring && (
          <Field label="Nodes to watch" hint="Each ticked node gets a node exporter. Untick any you don't want touched.">
            <div className="flex flex-wrap gap-3">
              {usableNodes(nodes).map((n) => (
                <label key={n.id} className="flex items-center gap-1 text-sm">
                  <input type="checkbox" checked={!skip.has(n.id)} onChange={() => toggleSkip(n.id)} /> {n.name}
                </label>
              ))}
            </div>
          </Field>
        )}
        <ul className="space-y-1 text-sm">
          {wanted.parts.map((p) => <li key={p.key}>{p.label} on <strong>{p.node.name}</strong></li>)}
        </ul>
        <p role="note" className="rounded border border-amber-500/40 bg-amber-500/10 p-3 text-sm dark:text-amber-300">
          This changes {touched.length} node{touched.length === 1 ? "" : "s"}: <strong>{touched.map((n) => n.name).join(", ") || "none"}</strong>.
          Docker is installed on any of them that doesn't have it yet, which changes the node. Go back and pick other nodes if any of these should be left alone.
        </p>
        <p className="text-xs text-slate-500">
          {monitoring
            ? "We start a node exporter on each node you left ticked, then Prometheus pointed at them, then Grafana pointed at Prometheus with a ready-made dashboard. Each runs in Docker, installed first if missing, so the first time can take several minutes. Sign in to Grafana as admin with the password shown after you build it."
            : `We start the database first, then the web server${wanted.parts.filter((p) => p.app === "wordpress").length === 1 ? "" : "s"} once it runs${hasLb ? ", then the load balancer pointed at them" : ""}. Each runs in Docker, installed first if missing, so the first time can take several minutes. A database password is made for you.`}
        </p>
        {problems.length > 0 && <ul role="alert" className="list-disc pl-5 text-sm dark:text-amber-400">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
        {failures.map((m) => <p key={m} role="alert" className="text-sm dark:text-red-400">{m}</p>)}
        <Button disabled={problems.length > 0} onClick={start}>Build it on these nodes</Button>
      </div>
    );
  }

  const url = siteUrl(parts, (p) => statusOf(p.node, p.app));
  const allRunning = parts.length > 0 && parts.every((p) => statusOf(p.node, p.app)?.phase === "running");
  // A node that could not finish WordPress's setup says so in its status, and the person has to do it right away.
  const handed = build.setupDone || setupWasHanded(projectId);
  const setupProblem = parts.filter((p) => p.app === "wordpress").map((p) => statusOf(p.node, p.app)?.message ?? "").find((m) => /first-time setup was not finished|already set up by someone else/i.test(m));
  const busy = parts.some((p) => ["deploying", "removing"].includes(statusOf(p.node, p.app)?.phase ?? ""));
  const failed = parts.map((p) => ({ p, s: statusOf(p.node, p.app) })).filter((x) => x.s?.phase === "failed");

  return (
    <div className="space-y-4">
      {failures.map((m) => <p key={m} role="alert" className="text-sm dark:text-red-400">{m}</p>)}
      {build.refused.size > 0 && !build.dataChoice && (
        <ExistingDataChoice
          parts={pending?.parts.filter((p) => build.refused.has(p.key)).map((p) => `${p.label} on ${p.node.name}`) ?? []}
          onReuse={(password) => chooseData("reuse", password)}
          onFresh={() => chooseData("move_aside")}
        />
      )}
      {limitDropped.size > 0 && (
        <p role="note" className="rounded border border-amber-500/40 bg-amber-500/10 p-3 text-sm dark:text-amber-300">
          {[...limitDropped].join(", ")} {limitDropped.size === 1 ? "has" : "have"} an older agent, so the memory limit you typed was not applied there. The app was started without one until the agent is updated.
        </p>
      )}
      {olderAgents.size > 0 && (
        <p role="note" className="rounded border border-amber-500/40 bg-amber-500/10 p-3 text-sm dark:text-amber-300">
          {[...olderAgents].join(", ")} {olderAgents.size === 1 ? "has" : "have"} an older agent, so the monitoring app{olderAgents.size === 1 ? "" : "s"} there listen{olderAgents.size === 1 ? "s" : ""} on every network interface until the agent is updated.
        </p>
      )}
      <ul className="space-y-2">
        {parts.map((p) => {
          const s = statusOf(p.node, p.app);
          return (
            <li key={p.key} className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm dark:border-slate-800">
              <span>{p.label} on {p.node.name}: {s ? phaseLabel(s.phase) : "Waiting for its turn"}</span>
              <StatusBadge status={appBadge(s)} />
            </li>
          );
        })}
      </ul>
      {pending && step?.kind === "wait" && (
        <div className="space-y-2">
          {(() => {
            const down = pending.parts.flatMap((p) => { const q = queryOf(p.node, p.app); return q?.isError ? [{ name: p.node.name, message: q.error instanceof Error ? q.error.message : "no answer" }] : []; });
            return down.length > 0
              ? <p role="alert" className="text-sm dark:text-amber-400">{down.map((d) => `${d.name} can't be reached: ${d.message}`).join(". ")}. Bring it back, or stop waiting.</p>
              : <p className="text-sm text-slate-500">{step.why} This can take a few minutes the first time.</p>;
          })()}
          <Button variant="outline" onClick={() => { stopWaiting(projectId); redraw((n) => n + 1); }}>Stop waiting (removes nothing)</Button>
        </div>
      )}
      {failed.map(({ p, s }) => (
        <div key={p.key} role="alert" className="space-y-1 rounded-md p-3 text-sm dark:bg-red-950/40 dark:text-red-300">
          <p className="font-medium">{p.label} on {p.node.name} failed. {failureHint(s?.message)}</p>
          {s?.message && <p className="break-words font-mono text-xs">{s.message}</p>}
          <p>The build stops here. Remove everything and try again once that is fixed.</p>
        </div>
      ))}
      {setupProblem && <p role="alert" className="rounded border border-red-500/40 bg-red-500/10 p-3 text-sm dark:text-red-300">{setupProblem}</p>}
      {allRunning && url && !monitoring && !handed && <FirstOpenerWarning />}
      {allRunning && !monitoring && handed && !shownAdminPassword && !setupProblem && (
        <p role="note" className="rounded border border-slate-500/40 bg-slate-500/10 p-3 text-sm dark:text-slate-300">
          WordPress is already set up, with an administrator password that was shown once when it was built. If you did not save it, remove the web server and its data and build again.
        </p>
      )}
      {allRunning && url && (
        <a className="inline-flex items-center gap-1 text-sm hover:underline dark:text-indigo-400" href={url} target="_blank" rel="noreferrer">
          {monitoring ? "Open Grafana" : handed ? "Open the site" : "Open the site and finish WordPress setup"} <ExternalLink size={14} aria-hidden />
        </a>
      )}
      {shownAdminPassword && !setupProblem && (
        <div className="space-y-2 rounded-md p-3 text-sm dark:bg-slate-800">
          <p>WordPress administrator password. Sign in as <strong>admin</strong>. Write it down: it is shown only here and is gone once you reload or leave this page.</p>
          <p className="select-all font-mono">{shownAdminPassword}</p>
          <Button variant="outline" onClick={() => { build.shownAdminPassword = null; redraw((n) => n + 1); }}>I have saved it</Button>
        </div>
      )}
      {shownPassword && (
        <div className="space-y-2 rounded-md p-3 text-sm dark:bg-slate-800">
          <p>{monitoring ? "Grafana admin password." : "Database password."} Write it down: it is shown only here and is gone once you reload or leave this page.</p>
          <p className="select-all font-mono">{shownPassword}</p>
          <Button variant="outline" onClick={() => { build.shownPassword = null; redraw((n) => n + 1); }}>I have saved it</Button>
        </div>
      )}
      {!pending && !busy && kind === "web" && !found.some((p) => p.app === "wordpress") && found.find((p) => p.app === "mariadb") && (
        <AddWebServer db={found.find((p) => p.app === "mariadb") as NodePart} nodes={usableNodes(nodes)} />
      )}
      {!busy && (
        !confirming ? <Button variant="outline" onClick={() => setConfirming(true)}>Remove everything</Button> : (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>Remove every part of this project?</span>
            <Button variant="danger" disabled={remove.isPending} onClick={() => removeAll(false)}>Remove, keep my data</Button>
            <Button variant="danger" disabled={remove.isPending} onClick={() => removeAll(true)}>Remove and delete everything</Button>
            <Button variant="outline" onClick={() => setConfirming(false)}>Cancel</Button>
          </div>
        )
      )}
    </div>
  );
}
