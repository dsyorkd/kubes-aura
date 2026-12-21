import { useMemo, useState } from "react";
import clsx from "clsx";
import { Check, X } from "lucide-react";
import { Link } from "react-router-dom";
import type { Cluster, PiNode } from "@/api/types";
import { ramLabel, planOnCluster, planOnNodes, verdict, type Pins } from "./placement";
import { layoutComponents, type Component, type Project } from "./catalog";
import { Field, inputClass } from "@/components/ui";
import ClusterDeploy from "./ClusterDeploy";
import NodeDeploy from "./NodeDeploy";

const runnable = (c: Cluster) => c.status === "active" || c.status === "degraded";

/** "pi-03 · 4 GB", with a cross when the node cannot host the part, so the choice explains itself. */
const optionLabel = (ok: boolean, n: PiNode) => `${ok ? "✓" : "✗"} ${n.name} · ${ramLabel(n.memory)}`;

/**
 * Lets a person see where a project fits: on separate nodes they can pick one by one, or on a running Kubernetes
 * cluster. Every part says why it fits or why it does not.
 */
export default function PlacementPicker({ project, nodes, clusters }: { project: Project; nodes: PiNode[]; clusters: Cluster[] }) {
  const layouts = project.layouts ?? [];
  const [layoutId, setLayoutId] = useState(layouts[0]?.id);
  const [target, setTarget] = useState<"nodes" | number>("nodes");
  const [pins, setPins] = useState<Pins>({});
  const layout = layouts.find((l) => l.id === layoutId) ?? layouts[0];
  const comps = useMemo(() => (layout ? layoutComponents(project, layout) : project.components), [project, layout]);
  const plan = useMemo(() => planOnNodes(comps, nodes, pins), [comps, nodes, pins]);
  const running = clusters.filter(runnable);
  const onCluster = typeof target === "number" ? clusters.find((c) => c.id === target) : undefined;
  const clusterPlan = onCluster ? planOnCluster(comps, onCluster, nodes) : undefined;

  return (
    <div className="space-y-4">
      {layouts.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Layout">
          {layouts.map((l) => (
            <button key={l.id} type="button" aria-pressed={l.id === layout?.id}
              onClick={() => { setLayoutId(l.id); setPins({}); }}
              className={clsx("rounded-full border px-3 py-1 text-sm", l.id === layout?.id ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300" : "border-slate-300 dark:border-slate-700")}>
              {l.title}
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2" role="group" aria-label="Where to run it">
        <TargetButton active={target === "nodes"} onClick={() => setTarget("nodes")}>On separate nodes</TargetButton>
        {clusters.map((c) => (
          <TargetButton key={c.id} active={target === c.id} onClick={() => setTarget(c.id)}>
            {`On cluster ${c.name}${runnable(c) ? "" : ` (${c.status})`}`}
          </TargetButton>
        ))}
      </div>
      {clusters.length > 0 && running.length === 0 && <p className="text-xs text-slate-500">None of your clusters is running yet, so only separate nodes are possible.</p>}

      {target === "nodes" ? (
        <>
          <ul className="space-y-2">
            {plan.placed.map((p, i) => (
              <li key={i} className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-medium capitalize">{p.component.role}</span>
                    <span className="ml-2 text-xs text-slate-500">{p.component.minMemoryGB > 0 ? `needs ${p.component.minMemoryGB} GB or more` : "any node"}</span>
                  </div>
                  <Field label="Node">
                    <select aria-label={`Node for ${p.component.role} ${i + 1}`} className={inputClass} value={p.pinned ? p.node?.id ?? "" : ""}
                      onChange={(e) => setPins((x) => ({ ...x, [i]: e.target.value === "" ? undefined : Number(e.target.value) }))}>
                      <option value="">{p.node && !p.pinned ? `Choose for me (${p.node.name})` : "Choose for me"}</option>
                      {nodes.map((n) => <option key={n.id} value={n.id}>{optionLabel(verdict(p.component, n).ok, n)}</option>)}
                    </select>
                  </Field>
                </div>
                <Status ok={!p.problem && !!p.node} text={p.problem ?? (p.node ? verdict(p.component, p.node).reason : "")} />
              </li>
            ))}
          </ul>
          <Result ok={plan.ok} good={`Everything fits on ${comps.length} of your ${nodes.length} nodes.`} bad={plan.summary} />
          {plan.ok && project.path && <Link className="text-sm text-indigo-600 underline dark:text-indigo-400" to={project.path}>Open the guided build</Link>}
          {plan.ok && !project.path && project.nodeDeploy && <NodeDeploy plan={plan} nodes={nodes} />}
          {plan.ok && !project.path && !project.nodeDeploy && project.k8sDeploy && (
            <p className="text-sm text-slate-500">Building this onto separate nodes isn't ready yet. Pick a cluster above to build it now.</p>
          )}
        </>
      ) : clusterPlan && (
        <>
          <Result ok={clusterPlan.ok} good={clusterPlan.reason} bad={clusterPlan.reason} />
          {clusterPlan.ok && <ClusterSection project={project} comps={comps} cluster={clusterPlan.cluster} members={clusterPlan.members} />}
        </>
      )}
    </div>
  );
}

/** Deploy onto the cluster when the project can be built there, and say so plainly when it cannot. */
function ClusterSection(p: { project: Project; comps: Component[]; cluster: Cluster; members: PiNode[] }) {
  const replicatedDb = p.comps.filter((c) => c.role === "database").length > 1;
  if (!p.project.k8sDeploy) return <p className="text-sm text-slate-500">Building this one onto a cluster isn't ready yet. You can still see that it fits.</p>;
  if (replicatedDb && p.project.id !== "monitoring") return <p className="text-sm text-slate-500">A replicated database can't be built onto a cluster yet. Pick the layout with one database to build it.</p>;
  return <ClusterDeploy {...p} />;
}

function TargetButton(p: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button type="button" aria-pressed={p.active} onClick={p.onClick}
      className={clsx("rounded-lg border px-3 py-1.5 text-sm", p.active ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300" : "border-slate-300 dark:border-slate-700")}>
      {p.children}
    </button>
  );
}

function Status({ ok, text }: { ok: boolean; text: string }) {
  if (!text) return null;
  return (
    <p className={clsx("mt-2 flex items-start gap-1.5 text-xs", ok ? "text-green-700 dark:text-green-400" : "text-amber-700 dark:text-amber-400")}>
      {ok ? <Check size={14} aria-hidden className="mt-px shrink-0" /> : <X size={14} aria-hidden className="mt-px shrink-0" />}{text}
    </p>
  );
}

function Result({ ok, good, bad }: { ok: boolean; good: string; bad: string }) {
  return (
    <p role="status" className={clsx("rounded-md p-3 text-sm", ok ? "bg-green-50 text-green-800 dark:bg-green-950/40 dark:text-green-300" : "bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300")}>
      {ok ? good : bad}
    </p>
  );
}
