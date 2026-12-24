import { useState } from "react";
import { useApplySystemChange, usePlanSystemChange, type SecurityFail2ban, type SecurityJail, type SystemChangeRequest } from "@/api/hooks";
import { Button, Card, Empty } from "@/components/ui";
import { ChangeOutcome, ChangePlan, PlanError } from "./NodeSystem";

/** What to send to ban an address in a jail. The node refuses addresses it needs itself (this controller, its own, its gateway). */
export function banRequest(jail: string, ip: string): SystemChangeRequest | null {
  const a = ip.trim();
  if (!jail || !a) return null;
  return { kind: "security", security_action: "fail2ban_ban", security_jail: jail, security_ip: a };
}

/** What to send to let a banned address back in. */
export function unbanRequest(jail: string, ip: string): SystemChangeRequest {
  return { kind: "security", security_action: "fail2ban_unban", security_jail: jail, security_ip: ip };
}

/** The list of banned addresses for a jail, in words, including that the node only listed the first of them. */
export function bannedText(j: SecurityJail): string {
  const n = j.banned_ips?.length ?? 0;
  if (n === 0) return (j.currently_banned ?? 0) > 0 ? `${j.currently_banned} banned now (the node did not list them)` : "nobody is banned now";
  return j.banned_truncated ? `${j.currently_banned ?? n} banned now, the first ${n} are listed` : `${n} banned now`;
}

function JailRow({ nodeId, jail }: { nodeId: number; jail: SecurityJail }) {
  const plan = usePlanSystemChange(nodeId);
  const apply = useApplySystemChange(nodeId);
  const [ip, setIp] = useState("");
  const [req, setReq] = useState<SystemChangeRequest | null>(null);
  const start = (r: SystemChangeRequest | null) => { if (!r) return; setReq(r); apply.reset(); plan.mutate(r); };
  const busy = plan.isPending || apply.isPending;
  return (
    <li className="border-b border-slate-800 py-3 last:border-0">
      <p className="font-mono text-sm text-slate-100">{jail.name}</p>
      <p className="text-sm text-slate-400">{bannedText(jail)}; {jail.total_banned ?? 0} in total.</p>
      {(jail.banned_ips?.length ?? 0) > 0 && (
        <ul className="mt-1 space-y-1">
          {jail.banned_ips!.map((a) => (
            <li key={a} className="flex items-center gap-2 text-sm"><span className="font-mono">{a}</span>
              <Button variant="outline" disabled={busy} onClick={() => start(unbanRequest(jail.name, a))}>Let back in</Button></li>
          ))}
        </ul>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input aria-label={`Address to ban in ${jail.name}`} value={ip} onChange={(e) => setIp(e.target.value)} placeholder="address to ban"
          className="w-48 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-slate-100" />
        <Button disabled={busy || !ip.trim()} onClick={() => start(banRequest(jail.name, ip))}>Review ban</Button>
      </div>
      {plan.error && <PlanError error={plan.error} />}
      {plan.data && <ChangePlan plan={plan.data} busy={apply.isPending} onApply={() => req && apply.mutate(req)} />}
      <ChangeOutcome result={apply.data} error={apply.error} />
    </li>
  );
}

/** Ban or unban addresses by hand in the node's fail2ban jails. Each change is reviewed first and put back unless confirmed. */
export function Fail2banControls({ nodeId, data }: { nodeId: number; data?: SecurityFail2ban }) {
  if (!data?.installed || !data.active) return null;
  return (
    <Card title="Banned addresses">
      {(data.jails?.length ?? 0) === 0 ? <Empty>fail2ban has no jails.</Empty> : <ul>{data.jails!.map((j) => <JailRow key={j.name} nodeId={nodeId} jail={j} />)}</ul>}
    </Card>
  );
}
