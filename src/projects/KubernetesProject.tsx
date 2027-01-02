import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import clsx from "clsx";
import { Check } from "lucide-react";
import { useBootstrapCluster, useClusters, useCreateCluster, useDeleteCluster, useNodes, useProvisionNode } from "@/api/hooks";
import type { Cluster, PiNode } from "@/api/types";
import { useAuth } from "@/auth/AuthContext";
import { Button, Card, ErrorState, Field, LinkButton, Loading, inputClass } from "@/components/ui";
import {
  BUILT_BY_PROJECT, PRESETS, emptyPlan, failedBuilds, freeNodes, nextAction, isStalled, nodesNeeded, planProblems, plannedNodes, progressPercent, serversOf, suggestPlan, type Action, type Plan, type Preset,
} from "./plan";
import Topology, { type Slot } from "./Topology";
import { GB, describeNode } from "./format";
import { confirmDialog } from "@/components/dialogs";

const STEPS = ["Layout", "Pick nodes", "Review", "Build", "Done"] as const;

const SAVED = "pi-controller.k8s-project";

interface Saved { step: number; presetId: string; plan: Plan }

/** The build outlives the page, so a reload mid-build resumes at the build step with the same plan. */
function loadSaved(): Saved | null {
  try {
    const s = JSON.parse(localStorage.getItem(SAVED) ?? "null") as Saved | null;
    return s && s.step >= 3 && s.plan && Array.isArray(s.plan.workers) ? s : null;
  } catch {
    return null;
  }
}

/** Build a Kubernetes cluster: choose a layout, choose nodes, review, watch it build, then try it. */
export default function KubernetesProject() {
  const nodesQ = useNodes();
  const clustersQ = useClusters();
  const saved = useRef(loadSaved()).current;
  const [step, setStep] = useState(saved?.step ?? 0);
  const [preset, setPreset] = useState<Preset>(PRESETS.find((p) => p.id === saved?.presetId) ?? PRESETS[0]);
  const [plan, setPlan] = useState<Plan>(saved?.plan ? { ...emptyPlan(""), ...saved.plan } : emptyPlan("homelab"));

  useEffect(() => {
    if (step >= 3 && step < 4) localStorage.setItem(SAVED, JSON.stringify({ step, presetId: preset.id, plan }));
    else localStorage.removeItem(SAVED);
  }, [step, preset, plan]);

  if (nodesQ.isLoading || clustersQ.isLoading) return <Loading />;
  if (nodesQ.error || clustersQ.error) return <ErrorState error={nodesQ.error ?? clustersQ.error} />;
  const nodes = nodesQ.data?.nodes ?? [];

  function choose(p: Preset) {
    setPreset(p);
    setPlan((cur) => suggestPlan(p, nodes, cur.name));
    setStep(1);
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <Link className="text-sm text-slate-500 hover:underline" to="/projects">← All projects</Link>
        <h1 className="mt-1 text-2xl font-bold">Build a Kubernetes cluster</h1>
        <p className="mt-1 text-sm dark:text-slate-400">
          Kubernetes runs your apps across several computers and keeps them going when one fails. Pick a layout, and we'll install it on your nodes.
        </p>
      </div>
      <Stepper step={step} onJump={(i) => i < step && step !== 3 && setStep(i)} />

      {step === 0 && <FailedBuilds clusters={clustersQ.data?.clusters ?? []} />}
      {step === 0 && <LayoutStep onChoose={choose} nodes={nodes} />}
      {step === 1 && <PickStep preset={preset} plan={plan} setPlan={setPlan} nodes={nodes} onBack={() => setStep(0)} onNext={() => setStep(2)} />}
      {step === 2 && <ReviewStep preset={preset} plan={plan} setPlan={setPlan} nodes={nodes} clusters={clustersQ.data?.clusters ?? []} onBack={() => setStep(1)} onBuild={() => setStep(3)} />}
      {step === 3 && <BuildStep plan={plan} onCreated={(id) => setPlan((cur) => ({ ...cur, clusterId: id }))} onDone={() => setStep(4)} />}
      {step === 4 && <DoneStep plan={plan} nodes={nodes} />}
    </div>
  );
}

/** A build that failed leaves its cluster behind, holding its nodes; say so here, with the way out. */
function FailedBuilds({ clusters }: { clusters: Cluster[] }) {
  const { can } = useAuth();
  const del = useDeleteCluster();
  return (
    <>
      {failedBuilds(clusters).map((c) => (
        <Card key={c.id} title={`The build of ${c.name} did not finish`}>
          <div className="space-y-3 text-sm">
            {c.status_message && <p role="alert" className="rounded-md p-3 dark:bg-red-950 dark:text-red-200">{c.status_message}</p>}
            <p>Its nodes stay with it until you remove it. Remove it to build again under the same name, or open it to see what happened.</p>
            <div className="flex flex-wrap gap-2">
              {can("admin") && (
                <Button variant="danger" disabled={del.isPending}
                  onClick={async () => { if (await confirmDialog({ title: "Remove cluster", message: `Remove ${c.name} and free its nodes?`, confirmLabel: "Remove", danger: true })) del.mutate(c.id); }}>
                  Remove it and start again
                </Button>
              )}
              <LinkButton variant="outline" to={`/clusters/${c.id}`}>Open it</LinkButton>
            </div>
          </div>
        </Card>
      ))}
    </>
  );
}

function Stepper({ step, onJump }: { step: number; onJump: (i: number) => void }) {
  return (
    <ol className="flex flex-wrap gap-2" aria-label="Progress">
      {STEPS.map((label, i) => (
        <li key={label} aria-current={i === step ? "step" : undefined}>
          <button type="button" onClick={() => onJump(i)} disabled={i >= step}
            className={clsx("flex items-center gap-2 rounded-full border px-3 py-1 text-sm disabled:cursor-default",
              i < step && "dark:border-green-900 dark:bg-green-950 dark:text-green-300",
              i === step && "font-medium dark:border-indigo-700 dark:bg-indigo-950 dark:text-indigo-200",
              i > step && "text-slate-500 dark:border-slate-800")}>
            {i < step ? <Check size={14} aria-label="done" /> : <span className="text-xs">{i + 1}</span>}
            {label}
          </button>
        </li>
      ))}
    </ol>
  );
}

const slotsFor = (preset: Preset) => ({
  controlPlane: {} as Slot,
  extraServers: Array.from({ length: serversOf(preset) - 1 }, () => ({}) as Slot),
  workers: Array.from({ length: preset.workers ?? 2 }, () => ({}) as Slot),
});

function LayoutStep({ onChoose, nodes }: { onChoose: (p: Preset) => void; nodes: PiNode[] }) {
  const have = freeNodes(nodes).length;
  return (
    <div className="space-y-3">
      <p className="text-sm">You have <strong>{have}</strong> free {have === 1 ? "node" : "nodes"}. Choose a layout:</p>
      <div className="grid gap-4 md:grid-cols-2">
        {PRESETS.map((p) => {
          const need = nodesNeeded(p);
          const enough = p.workers === null || have >= need;
          const s = slotsFor(p);
          return (
            <button key={p.id} type="button" onClick={() => onChoose(p)}
              className={clsx(((p.workers ?? 0) >= 3 || (p.servers ?? 1) >= 3) && "md:col-span-2", "rounded-lg border p-4 text-left hover:border-indigo-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-slate-800 dark:bg-slate-900")}>
              <div className="flex items-center justify-between">
                <span className="font-semibold">{p.title}</span>
                {p.badge && <span className="rounded-full px-2 py-0.5 text-xs dark:bg-indigo-950 dark:text-indigo-300">{p.badge}</span>}
              </div>
              <div className="my-3">
                {p.workers === null
                  ? <p className="py-8 text-center text-sm text-slate-400">You decide the roles</p>
                  : <Topology controlPlane={s.controlPlane} extraServers={s.extraServers} workers={s.workers} alsoRunsApps={p.workers === 0} />}
              </div>
              <p className="text-sm dark:text-slate-400">{p.blurb}</p>
              <p className={clsx("mt-2 text-xs", enough ? "dark:text-green-400" : "dark:text-amber-400")}>
                {p.workers === null ? "Any number of nodes" : enough ? `Needs ${need} ${need === 1 ? "node" : "nodes"}: you have enough` : `Needs ${need} ${need === 1 ? "node" : "nodes"}: add ${need - have} more`}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PickStep({ preset, plan, setPlan, nodes, onBack, onNext }: {
  preset: Preset; plan: Plan; setPlan: (p: Plan) => void; nodes: PiNode[]; onBack: () => void; onNext: () => void;
}) {
  const { can } = useAuth();
  const pool = freeNodes(nodes);
  const problems = planProblems({ ...plan, name: "ok" }, nodes, preset);
  const fixed = preset.workers !== null;
  const setCp = (id: number) => setPlan({ ...plan, controlPlane: id, extraServers: plan.extraServers.filter((w) => w !== id), workers: plan.workers.filter((w) => w !== id) });
  const setWorker = (i: number, id: number) => setPlan({ ...plan, workers: plan.workers.map((w, j) => (j === i ? id : w)) });
  const setServer = (i: number, id: number) => setPlan({ ...plan, extraServers: plan.extraServers.map((w, j) => (j === i ? id : w)) });
  const taken = (except?: number) => new Set([plan.controlPlane, ...plan.extraServers, ...plan.workers].filter((x) => x !== undefined && x !== except));
  const toggle = (id: number) =>
    setPlan({ ...plan, workers: plan.workers.includes(id) ? plan.workers.filter((w) => w !== id) : [...plan.workers, id] });
  const nodeSlot = (id?: number): Slot => {
    const n = nodes.find((x) => x.id === id);
    return n ? { label: n.name, sub: n.memory ? `${Math.round(n.memory / GB)} GB` : undefined, status: n.status } : {};
  };
  const wantWorkers = preset.workers ?? Math.max(plan.workers.length, 1);
  const slots = Array.from({ length: wantWorkers }, (_, i) => nodeSlot(plan.workers[i]));
  const serverSlots = Array.from({ length: serversOf(preset) - 1 }, (_, i) => nodeSlot(plan.extraServers[i]));

  return (
    <Card title={`Pick nodes for "${preset.title}"`}>
      <div className="space-y-4">
        <Topology controlPlane={nodeSlot(plan.controlPlane)} extraServers={serverSlots} workers={fixed && preset.workers === 0 ? [] : slots} alsoRunsApps={preset.workers === 0} />
        {pool.length === 0 && <p className="text-sm text-slate-500">No free nodes yet.</p>}
        <Field label="Control plane" hint="The node that runs Kubernetes itself. The one with the most RAM is a good choice.">
          <select className={inputClass} value={plan.controlPlane ?? ""} onChange={(e) => setCp(Number(e.target.value))}>
            <option value="" disabled>Choose a node…</option>
            {pool.map((n) => <option key={n.id} value={n.id}>{describeNode(n)}</option>)}
          </select>
        </Field>
        {serverSlots.map((_, i) => (
          <Field key={`s${i}`} label={`Control plane server ${i + 2}`}>
            <select className={inputClass} value={plan.extraServers[i] ?? ""} onChange={(e) => setServer(i, Number(e.target.value))}>
              <option value="" disabled>Choose a node…</option>
              {pool.filter((n) => n.id === plan.extraServers[i] || !taken().has(n.id)).map((n) => <option key={n.id} value={n.id}>{describeNode(n)}</option>)}
            </select>
          </Field>
        ))}
        {fixed
          ? Array.from({ length: preset.workers ?? 0 }, (_, i) => (
              <Field key={i} label={`Worker ${i + 1}`}>
                <select className={inputClass} value={plan.workers[i] ?? ""} onChange={(e) => setWorker(i, Number(e.target.value))}>
                  <option value="" disabled>Choose a node…</option>
                  {pool.filter((n) => n.id === plan.workers[i] || !taken().has(n.id)).map((n) => <option key={n.id} value={n.id}>{describeNode(n)}</option>)}
                </select>
              </Field>
            ))
          : (
            <fieldset className="space-y-1 text-sm">
              <legend className="font-medium">Workers</legend>
              {pool.filter((n) => n.id !== plan.controlPlane && !plan.extraServers.includes(n.id)).map((n) => (
                <label key={n.id} className="flex items-center gap-2">
                  <input type="checkbox" checked={plan.workers.includes(n.id)} onChange={() => toggle(n.id)} />{describeNode(n)}
                </label>
              ))}
            </fieldset>
          )}
        {problems.length > 0 && (
          <ul className="space-y-1 text-sm dark:text-amber-300" role="status">
            {problems.map((p) => <li key={p}>{p}</li>)}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={onBack}>Back</Button>
          <Button disabled={problems.length > 0} onClick={onNext}>Next</Button>
          {can("admin") && <LinkButton variant="outline" to="/nodes/add">Add another node</LinkButton>}
        </div>
      </div>
    </Card>
  );
}

function ReviewStep({ preset, plan, setPlan, nodes, clusters, onBack, onBuild }: {
  preset: Preset; plan: Plan; setPlan: (p: Plan) => void; nodes: PiNode[]; clusters: Cluster[]; onBack: () => void; onBuild: () => void;
}) {
  const { can } = useAuth();
  const problems = planProblems(plan, nodes, preset, clusters);
  const slot = (id?: number): Slot => {
    const n = nodes.find((x) => x.id === id);
    return n ? { label: n.name, sub: n.ip_address } : {};
  };
  return (
    <Card title="Review">
      <div className="space-y-4 text-sm">
        <Topology controlPlane={slot(plan.controlPlane)} extraServers={plan.extraServers.map(slot)} workers={plan.workers.map(slot)} alsoRunsApps={plan.workers.length === 0 && plan.extraServers.length === 0} />
        <Field label="Cluster name" hint="Letters, digits, dots, hyphens or underscores.">
          <input className={inputClass} value={plan.name} maxLength={63} onChange={(e) => setPlan({ ...plan, name: e.target.value.trim() })} />
        </Field>
        <p>
          This installs K3s, a small Kubernetes, on {1 + plan.extraServers.length + plan.workers.length} {1 + plan.extraServers.length + plan.workers.length === 1 ? "node" : "nodes"}{plan.extraServers.length > 0 ? ", with a control plane that keeps working if one server fails" : ""}. It downloads from the internet and takes a few minutes. You can close this page while it works: the controller carries on and the page shows where it got to when you come back.
        </p>
        {problems.length > 0 && <ul className="space-y-1 dark:text-amber-300" role="status">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
        {!can("operator") && <p className="text-slate-500">Building needs the operator role. Ask an admin, or sign in as one.</p>}
        <div className="flex gap-2">
          <Button variant="outline" onClick={onBack}>Back</Button>
          <Button disabled={problems.length > 0 || !can("operator")} onClick={onBuild}>Build it</Button>
        </div>
      </div>
    </Card>
  );
}

function BuildStep({ plan, onCreated, onDone }: { plan: Plan; onCreated: (id: number) => void; onDone: () => void }) {
  const nodesQ = useNodes();
  const clustersQ = useClusters();
  const create = useCreateCluster();
  const bootstrap = useBootstrapCluster();
  const provision = useProvisionNode();
  const fired = useRef("");
  const [retries, setRetries] = useState(0);

  const nodes = nodesQ.data?.nodes ?? [];
  const clusters = clustersQ.data?.clusters ?? [];
  const loaded = !!nodesQ.data && !!clustersQ.data;
  const action = loaded ? nextAction(plan, clusters, nodes) : null;
  const key = action ? `${JSON.stringify(action)}#${retries}` : "";
  const lastError = create.error ?? bootstrap.error ?? provision.error;

  // How long the page has been waiting on this same step, so a controller that stopped working through the plan shows.
  const stepKey = action ? JSON.stringify(action) : "";
  const [since, setSince] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { setSince(Date.now()); setNow(Date.now()); }, [stepKey]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const stalled = action?.kind === "wait" && isStalled(since, now);

  useEffect(() => {
    if (!action || fired.current === key) return;
    fired.current = key;
    if (action.kind === "create") create.mutate({ name: plan.name, description: BUILT_BY_PROJECT, nodes: plannedNodes(plan), start: true }, { onSuccess: (c) => onCreated(c.id) });
    else if (action.kind === "bootstrap") bootstrap.mutate({ clusterId: action.clusterId, nodeId: action.nodeId, ha: action.ha });
    else if (action.kind === "join") provision.mutate({ id: action.nodeId, clusterId: action.clusterId, role: action.role });
    else if (action.kind === "done") onDone();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  function retry(r: NonNullable<Extract<Action, { kind: "failed" }>["retry"]>) {
    fired.current = "";
    setRetries((n) => n + 1);
    if (r.kind === "bootstrap") bootstrap.mutate({ clusterId: r.clusterId, nodeId: r.nodeId, ha: r.ha });
    else provision.mutate({ id: r.nodeId, clusterId: r.clusterId, role: r.role });
  }

  if (!loaded) return <Loading />;
  const pct = progressPercent(plan, clusters, nodes);
  const failed = action?.kind === "failed" ? action : null;
  const label = action?.kind === "wait" ? action.reason
    : action?.kind === "create" ? "Creating the cluster…"
    : action?.kind === "bootstrap" ? "Starting the install…"
    : action?.kind === "join" ? (action.role === "master" ? "Sending a control plane server to join…" : "Sending a worker to join…") : "Finishing up…";

  return (
    <Card title="Building your cluster">
      <div className="space-y-4 text-sm">
        <div role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className="h-2 overflow-hidden rounded-full dark:bg-slate-800">
          <div className="h-full bg-indigo-600 transition-all" style={{ width: `${pct}%` }} />
        </div>
        <p role="status">{failed ? "Something went wrong." : label}</p>
        {failed && (
          <div role="alert" className="space-y-3 rounded-md p-3 dark:bg-red-950 dark:text-red-200">
            <p>{failed.reason}</p>
            {failed.retry && <Button onClick={() => retry(failed.retry!)}>Try again</Button>}
          </div>
        )}
        {stalled && action?.kind === "wait" && (
          <div role="alert" className="space-y-3 rounded-md p-3 dark:bg-amber-950 dark:text-amber-200">
            <p>This has not moved for a while. The controller may have stopped working through the build, or a node may be stuck. Check the node's page, or the controller's log.</p>
            <div className="flex flex-wrap gap-2">
              {action.join && <Button variant="outline" onClick={() => retry(action.join!)}>Send {nodes.find((n) => n.id === action.join!.nodeId)?.name ?? "it"} from here</Button>}
              <LinkButton variant="outline" to="/nodes">Open the nodes</LinkButton>
            </div>
          </div>
        )}
        {lastError && (
          <div className="space-y-2">
            <ErrorState error={lastError} />
            {/* A failed create or join is sent again from here; what was already built is kept. */}
            <Button onClick={() => { create.reset(); bootstrap.reset(); provision.reset(); fired.current = ""; setRetries((r) => r + 1); }}>Try that step again</Button>
          </div>
        )}
        <p className="text-slate-500">
          Keep this page open until it finishes: this browser sends each step, so closing it pauses the build, and the nodes still waiting to join wait.
          Reopen it in the same browser and it carries on from where it was.
        </p>
      </div>
    </Card>
  );
}

function DoneStep({ plan, nodes }: { plan: Plan; nodes: PiNode[] }) {
  const name = (id?: number) => nodes.find((n) => n.id === id)?.name;
  return (
    <Card title="Your cluster is running 🎉">
      <div className="space-y-3 text-sm">
        <Topology controlPlane={{ label: name(plan.controlPlane), status: "ready" }}
          extraServers={plan.extraServers.map((id) => ({ label: name(id), status: "ready" }))}
          workers={plan.workers.map((id) => ({ label: name(id), status: "ready" }))} alsoRunsApps={plan.workers.length === 0 && plan.extraServers.length === 0} />
        <p>Kubernetes is up on {1 + plan.extraServers.length + plan.workers.length} {1 + plan.extraServers.length + plan.workers.length === 1 ? "node" : "nodes"}. You can see it under Clusters, or pick another project to build on the same nodes.</p>
        <div className="flex gap-2">
          <LinkButton to="/clusters">View cluster</LinkButton>
          <LinkButton variant="outline" to="/projects">Pick your next project</LinkButton>
        </div>
      </div>
    </Card>
  );
}
