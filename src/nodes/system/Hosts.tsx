import { useState } from "react";
import { useApplySystemChange, useHosts, usePlanSystemChange, type HostsEntry, type HostsResponse, type SystemChangeRequest } from "@/api/hooks";
import { Button, Card, Empty, ErrorState } from "@/components/ui";
import { ChangeOutcome, ChangePlan, PlanError, isAgentTooOld } from "./NodeSystem";

/** Names as typed (spaces or commas between them) become a clean list with no empty or repeated entries. */
export function splitNames(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const n of text.split(/[\s,]+/)) {
    const v = n.trim();
    if (v && !seen.has(v.toLowerCase())) { seen.add(v.toLowerCase()); out.push(v); }
  }
  return out;
}

/** What to send to add a line. Nothing is sent until there is an address and at least one name. */
export function hostsAddRequest(ip: string, names: string): SystemChangeRequest | null {
  const a = ip.trim();
  const list = splitNames(names);
  if (!a || list.length === 0) return null;
  return { kind: "hosts", hosts_action: "add", hosts_ip: a, hosts_names: list };
}

/** What to send to take away a line that was added from here. */
export function hostsRemoveRequest(e: Pick<HostsEntry, "ip" | "names">): SystemChangeRequest {
  return { kind: "hosts", hosts_action: "remove", hosts_ip: e.ip, hosts_names: e.names ?? [] };
}

/** Why a line cannot be taken away from here, in words. Empty when it can. */
export function hostsLineNote(e: HostsEntry): string {
  if (e.locked) return "kept as it is: it names this node or localhost";
  if (!e.ours) return "written by hand or by the system, so it is left alone";
  return "";
}

export function HostsView({ nodeId, data }: { nodeId: number; data: HostsResponse }) {
  const plan = usePlanSystemChange(nodeId);
  const apply = useApplySystemChange(nodeId);
  const [req, setReq] = useState<SystemChangeRequest | null>(null);
  const [ip, setIp] = useState("");
  const [names, setNames] = useState("");
  const start = (r: SystemChangeRequest | null) => { if (!r) return; setReq(r); apply.reset(); plan.mutate(r); };
  const field = "rounded border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-slate-100";
  const entries = data.entries ?? [];
  // The node leaves out booleans that are false, so a missing flag means false.
  const canChange = !!data.known && !!data.can_change;
  const add = hostsAddRequest(ip, names);
  return (
    <div className="space-y-4">
      <Card title="Names the node knows (hosts file)">
        {(data.warnings ?? []).map((w) => <p key={w} className="text-sm text-amber-300">{w}</p>)}
        {!data.known && <Empty>The hosts file could not be read on this node.</Empty>}
        {!!data.known && entries.length === 0 && <Empty>The hosts file has no entries.</Empty>}
        <ul>
          {entries.map((e) => (
            <li key={`${e.line}-${e.ip}`} className="flex flex-wrap items-center gap-2 border-b border-slate-800 py-2 text-sm last:border-0">
              <span className="font-mono text-slate-100">{e.ip}</span>
              <span className="text-slate-300">{(e.names ?? []).join(" ")}</span>
              {e.ours ? <span className="text-xs text-indigo-300">added here</span> : <span className="text-xs text-slate-500">{hostsLineNote(e)}</span>}
              {e.ours && !e.locked && canChange && <Button variant="outline" disabled={plan.isPending || apply.isPending} onClick={() => start(hostsRemoveRequest(e))}>Remove</Button>}
            </li>
          ))}
        </ul>
        {data.truncated && <p className="mt-2 text-xs text-slate-500">The list was cut short.</p>}
        {!canChange && !!data.known && <p className="mt-2 text-sm text-amber-300">This node's hosts file is not a plain file Pi Controller can replace, so it is shown but not changed.</p>}
        {plan.error && <PlanError error={plan.error} />}
        {plan.data && <ChangePlan plan={plan.data} busy={apply.isPending} onApply={() => { if (req) apply.mutate(req); }} />}
        <ChangeOutcome result={apply.data} error={apply.error} />
      </Card>
      {canChange && (
        <Card title="Add a name">
          <div className="flex flex-wrap items-center gap-2">
            <input aria-label="Address" value={ip} onChange={(e) => setIp(e.target.value)} placeholder="address, such as 192.0.2.10" className={`w-52 ${field}`} />
            <input aria-label="Names" value={names} onChange={(e) => setNames(e.target.value)} placeholder="one or more names" className={`w-64 ${field}`} />
            <Button disabled={plan.isPending || apply.isPending || !add} onClick={() => start(add)}>Review</Button>
          </div>
          <p className="mt-2 text-xs text-slate-500">Each line added here is marked, so Pi Controller can take it away again. Lines for this node's own name and localhost are never changed.</p>
        </Card>
      )}
    </div>
  );
}

export function HostsCard({ nodeId }: { nodeId: number }) {
  const q = useHosts(nodeId);
  if (q.isLoading) return <Card title="Names the node knows (hosts file)"><Empty>Reading the hosts file…</Empty></Card>;
  if (isAgentTooOld(q.error)) return null; // the other cards on this page already say the agent is old
  if (q.error || !q.data) return <Card title="Names the node knows (hosts file)"><ErrorState error={q.error ?? new Error("No answer")} /></Card>;
  return <HostsView nodeId={nodeId} data={q.data} />;
}
