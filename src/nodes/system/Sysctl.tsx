import { useState } from "react";
import { useApplySystemChange, usePlanSystemChange, useSysctl, type SysctlKey, type SysctlResponse, type SystemChangeRequest } from "@/api/hooks";
import { Button, Card, Empty, ErrorState } from "@/components/ui";
import { AgentTooOld, ChangeOutcome, ChangePlan, PlanError, isAgentTooOld } from "./NodeSystem";

/** What to send to set one kernel setting. The warning is acknowledged only when the person ticked it. */
export function sysctlSetRequest(key: string, value: string, ackRisk: boolean, allowNetboot: boolean): SystemChangeRequest | null {
  const v = value.trim();
  if (!key || !v) return null;
  return { kind: "sysctl", sysctl_action: "set", sysctl_key: key, sysctl_value: v, ack_risk: ackRisk || undefined, allow_netboot: allowNetboot || undefined };
}

/** What to send to stop saving one setting. The kernel keeps its current value until the node restarts. */
export function sysctlRemoveRequest(key: string): SystemChangeRequest {
  return { kind: "sysctl", sysctl_action: "remove", sysctl_key: key };
}

/** The line that says where a setting stands: what the kernel has, and what would hold after a restart. */
export function sysctlStanding(k: SysctlKey): string {
  if (!k.present) return "This kernel does not have this setting.";
  const parts = [`Now ${k.live || "unknown"}`];
  if (k.saved) parts.push(`saved by Pi Controller as ${k.saved}`);
  return parts.join(", ") + ".";
}

/** A later file that sets the setting again beats the saved value after a restart; say so plainly. */
export function sysctlOverrideText(k: SysctlKey): string {
  if (!k.overridden_by) return "";
  return `${k.overridden_by}${k.overridden_value ? ` sets it to ${k.overridden_value}` : " sets it"} too. That file wins after a restart, so a value saved here would not hold.`;
}

function SysctlRow({ nodeId, k, canChange, netboot }: { nodeId: number; k: SysctlKey; canChange: boolean; netboot: boolean }) {
  const plan = usePlanSystemChange(nodeId);
  const apply = useApplySystemChange(nodeId);
  const [value, setValue] = useState("");
  const [ack, setAck] = useState(false);
  const [netbootOk, setNetbootOk] = useState(false);
  const [req, setReq] = useState<SystemChangeRequest | null>(null);
  // The ticks belong to the change being reviewed: once it is sent for review they are cleared, and so is anything
  // typed afterwards, so a yes given for one value is never reused for another.
  const start = (r: SystemChangeRequest | null) => { if (!r) return; setReq(r); apply.reset(); plan.mutate(r); setAck(false); setNetbootOk(false); };
  const override = sysctlOverrideText(k);
  const isNet = k.key.startsWith("net.");
  return (
    <li className="border-b border-slate-800 py-3 last:border-0">
      <p className="font-mono text-sm text-slate-100">{k.key}</p>
      {k.description && <p className="text-sm text-slate-300">{k.description}</p>}
      <p className="text-sm text-slate-400">{sysctlStanding(k)}{k.range ? ` Allowed: ${k.range}.` : ""}</p>
      {k.risk && <p className="text-sm text-amber-300">{k.risk}</p>}
      {override && <p className="text-sm text-amber-300" data-testid="override">{override}</p>}
      {canChange && k.present && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input aria-label={`New value for ${k.key}`} value={value} onChange={(e) => { setValue(e.target.value); setAck(false); setNetbootOk(false); }} placeholder="new value"
            className="w-32 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-slate-100" />
          <Button disabled={plan.isPending || apply.isPending || !value.trim()} onClick={() => start(sysctlSetRequest(k.key, value, ack, netbootOk))}>Review</Button>
          {k.saved && <Button variant="outline" disabled={plan.isPending || apply.isPending} onClick={() => start(sysctlRemoveRequest(k.key))}>Stop saving</Button>}
        </div>
      )}
      {canChange && k.risk && (
        <label className="mt-2 flex items-center gap-2 text-sm text-slate-300">
          <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} /> I read the warning above and accept it
        </label>
      )}
      {canChange && netboot && isNet && (
        <label className="mt-2 flex items-center gap-2 text-sm text-amber-300">
          <input type="checkbox" checked={netbootOk} onChange={(e) => setNetbootOk(e.target.checked)} /> This node starts over the network; a network setting can stop it from starting
        </label>
      )}
      {plan.error && <PlanError error={plan.error} />}
      {plan.data && <ChangePlan plan={plan.data} busy={apply.isPending} onApply={() => req && apply.mutate(req)} />}
      <ChangeOutcome result={apply.data} error={apply.error} />
    </li>
  );
}

/** The kernel settings view: each curated setting with its live and saved value, and the files that set them. */
export function SysctlView({ nodeId, data }: { nodeId: number; data: SysctlResponse }) {
  return (
    <div className="space-y-4">
      <Card title="Kernel settings">
        <p className="text-sm text-slate-400">A short list of settings that are safe to change from here. They are saved in a file Pi Controller owns, and a change is put back by the node unless it is confirmed.</p>
        {data.problem && <p className="mt-2 text-sm text-amber-300">{data.problem}</p>}
        <ul className="mt-2">{(data.keys ?? []).map((k) => <SysctlRow key={k.key} nodeId={nodeId} k={k} canChange={!!data.can_change} netboot={!!data.netboot} />)}</ul>
      </Card>
      {(data.files?.length ?? 0) > 0 && (
        <Card title="Files that set kernel settings">
          <ul className="space-y-2 text-sm text-slate-300">
            {data.files!.map((f) => (
              <li key={f.path}><span className="font-mono">{f.path}</span>{f.ours ? " (ours)" : ""}
                {(f.settings?.length ?? 0) > 0 && <pre className="mt-1 whitespace-pre-wrap text-xs text-slate-400">{f.settings!.join("\n")}</pre>}</li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

export function SysctlCard({ nodeId }: { nodeId: number }) {
  const q = useSysctl(nodeId);
  if (q.isLoading) return <Card title="Kernel settings"><Empty>Reading the kernel settings…</Empty></Card>;
  if (isAgentTooOld(q.error)) return <AgentTooOld />;
  if (q.error || !q.data) return <Card title="Kernel settings"><ErrorState error={q.error ?? new Error("No answer")} /></Card>;
  return <SysctlView nodeId={nodeId} data={q.data} />;
}
