import { useState } from "react";
import { useApplySystemChange, useModules, usePlanSystemChange, type ModuleInfo, type ModulesResponse, type SystemChangeRequest } from "@/api/hooks";
import { Button, Card, Empty, ErrorState, fmtBytes } from "@/components/ui";
import { ChangeOutcome, ChangePlan, PlanError, isAgentTooOld } from "./NodeSystem";

type ModuleAction = "load" | "unload" | "persist" | "unpersist";

/** What to send for one module. A blank or dash-led name is not sent; the node checks the rest. */
export function moduleRequest(action: ModuleAction, name: string): SystemChangeRequest | null {
  const n = name.trim();
  if (!/^[A-Za-z0-9_][A-Za-z0-9_-]{0,55}$/.test(n)) return null;
  return { kind: "module", module_action: action, module_name: n };
}

/** A module's key: the kernel treats a dash and an underscore as the same. */
export function moduleKey(n: string): string {
  return n.toLowerCase().replace(/-/g, "_");
}

/** What a loaded module is used by, in words. A missing count is none. */
export function usedText(m: Pick<ModuleInfo, "used_count" | "used_by">): string {
  const n = m.used_count ?? 0;
  const by = m.used_by ?? [];
  if (n === 0 && by.length === 0) return "not used by anything";
  return `used ${n} time${n === 1 ? "" : "s"}${by.length ? ` by ${by.join(", ")}` : ""}`;
}

export function ModulesView({ nodeId, data }: { nodeId: number; data: ModulesResponse }) {
  const plan = usePlanSystemChange(nodeId);
  const apply = useApplySystemChange(nodeId);
  const [req, setReq] = useState<SystemChangeRequest | null>(null);
  const [name, setName] = useState("");
  const [filter, setFilter] = useState("");
  const start = (r: SystemChangeRequest | null) => { if (!r) return; setReq(r); apply.reset(); plan.mutate(r); };
  const busy = plan.isPending || apply.isPending;
  const canChange = !!data.can_change;
  const loaded = data.loaded ?? [];
  const persisted = data.persisted ?? [];
  const keptHere = new Set(persisted.filter((p) => p.ours).map((p) => moduleKey(p.name)));
  const shown = loaded.filter((m) => m.name.toLowerCase().includes(filter.trim().toLowerCase()));
  const field = "rounded border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-slate-100";
  return (
    <div className="space-y-4">
      <Card title="Kernel modules">
        {(data.warnings ?? []).map((w) => <p key={w} className="text-sm text-amber-300">{w}</p>)}
        {!data.known ? <Empty>The node's loaded modules could not be read.</Empty> : (
          <>
            <input data-unguarded aria-label="Filter modules" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="filter" className={`w-48 ${field}`} />
            {shown.length === 0 ? <Empty>No modules match.</Empty> : (
              <ul className="mt-2">
                {shown.map((m) => (
                  <li key={m.name} className="flex flex-wrap items-center gap-2 border-b border-slate-800 py-1 text-sm last:border-0">
                    <span className="font-mono text-slate-100">{m.name}</span>
                    <span className="text-slate-400">{fmtBytes(m.size_bytes ?? 0)} · {usedText(m)}</span>
                    {keptHere.has(moduleKey(m.name)) && <span className="text-xs text-indigo-300">kept at start</span>}
                    {canChange && <Button variant="outline" disabled={busy} onClick={() => start(moduleRequest("unload", m.name))}>Unload</Button>}
                    {canChange && !keptHere.has(moduleKey(m.name)) && <Button variant="outline" disabled={busy} onClick={() => start(moduleRequest("persist", m.name))}>Keep at start</Button>}
                  </li>
                ))}
              </ul>
            )}
            {data.truncated && <p className="mt-2 text-xs text-slate-500">The list was cut short.</p>}
          </>
        )}
        {plan.error && <PlanError error={plan.error} />}
        {plan.data && <ChangePlan plan={plan.data} busy={apply.isPending} onApply={() => { if (req) apply.mutate(req); }} />}
        <ChangeOutcome result={apply.data} error={apply.error} />
      </Card>
      <Card title="Loaded at every start">
        {persisted.length === 0 ? <Empty>No modules are listed to load at start.</Empty> : (
          <ul>
            {persisted.map((p) => (
              <li key={`${p.file}-${p.name}`} className="flex flex-wrap items-center gap-2 border-b border-slate-800 py-1 text-sm last:border-0">
                <span className="font-mono text-slate-100">{p.name}</span>
                <span className="text-slate-500">{p.file}</span>
                {p.ours && canChange ? <Button variant="outline" disabled={busy} onClick={() => start(moduleRequest("unpersist", p.name))}>Stop keeping</Button> : <span className="text-xs text-slate-500">listed by someone else, left alone</span>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      {canChange && (
        <Card title="Load a module">
          <div className="flex flex-wrap items-center gap-2">
            <input aria-label="Module name" value={name} onChange={(e) => setName(e.target.value)} placeholder="module name, such as i2c-dev" className={`w-56 ${field}`} />
            <Button disabled={busy || !moduleRequest("load", name)} onClick={() => start(moduleRequest("load", name))}>Review</Button>
          </div>
          <p className="mt-2 text-xs text-slate-500">A module runs inside the kernel: load only ones you know. Keeping a module at start is offered once it is loaded, so you can see the node is well first. Modules in use, tied to hardware, or providing network interfaces are not unloaded.</p>
          {data.netboot && <p className="mt-1 text-xs text-amber-300">This node starts from the network, so unloading is refused.</p>}
        </Card>
      )}
    </div>
  );
}

export function ModulesCard({ nodeId }: { nodeId: number }) {
  const q = useModules(nodeId);
  if (q.isLoading) return <Card title="Kernel modules"><Empty>Reading the kernel modules…</Empty></Card>;
  if (isAgentTooOld(q.error)) return null; // the other cards on this page already say the agent is old
  if (q.error || !q.data) return <Card title="Kernel modules"><ErrorState error={q.error ?? new Error("No answer")} /></Card>;
  return <ModulesView nodeId={nodeId} data={q.data} />;
}
