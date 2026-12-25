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

export type JailSetting = "bantime" | "findtime" | "maxretry";

/** What to send to set one number of a jail. The value is whole numbers only; the node checks the range. */
export function jailSetRequest(jail: string, setting: JailSetting, value: string): SystemChangeRequest | null {
  const v = value.trim();
  if (!jail || !/^\d{1,10}$/.test(v)) return null;
  return { kind: "security", security_action: "fail2ban_set", security_jail: jail, jail_setting: setting, jail_value: v };
}

/** What to send to stop setting a number from here (the jail goes back to what fail2ban's own files say). */
export function jailResetRequest(jail: string, setting: JailSetting): SystemChangeRequest {
  return { kind: "security", security_action: "fail2ban_reset", security_jail: jail, jail_setting: setting };
}

/** A length of time in the largest whole unit that holds it exactly: 90 -> "90 seconds", 3600 -> "1 hour". */
export function secondsText(n: number): string {
  if (n < 0) return "permanent";
  for (const [size, name] of [[86400, "day"], [3600, "hour"], [60, "minute"]] as const) {
    if (n >= size && n % size === 0) { const c = n / size; return `${c} ${name}${c === 1 ? "" : "s"}`; }
  }
  return `${n} second${n === 1 ? "" : "s"}`;
}

const SETTINGS: { key: JailSetting; label: string; hint: string; value: (j: SecurityJail) => number | undefined }[] = [
  { key: "bantime", label: "Ban time (seconds)", hint: "60 to 2592000", value: (j) => j.ban_seconds },
  { key: "findtime", label: "Look-back window (seconds)", hint: "60 to 604800", value: (j) => j.find_seconds },
  { key: "maxretry", label: "Failures allowed", hint: "1 to 50", value: (j) => j.max_retry },
];

/**
 * Whether a plan wants the confirmation tick. The node says so with `needs_ack`; a node built before that flag existed
 * only says it in a warning ("tick the box"), and the flag is dropped from the answer when false, so both are read.
 */
export function planNeedsTick(plan?: { needs_ack?: boolean; warnings?: string[] } | null): boolean {
  return !!plan && (plan.needs_ack === true || (plan.warnings ?? []).some((w) => w.includes("tick the box")));
}

function JailSettings({ nodeId, jail }: { nodeId: number; jail: SecurityJail }) {
  const plan = usePlanSystemChange(nodeId);
  const apply = useApplySystemChange(nodeId);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [req, setReq] = useState<SystemChangeRequest | null>(null);
  const [ack, setAck] = useState(false);
  // The tick belongs to the change under review: cleared whenever another change is sent for review.
  const start = (r: SystemChangeRequest | null) => { if (!r) return; setReq(r); setAck(false); apply.reset(); plan.mutate(r); };
  const busy = plan.isPending || apply.isPending;
  const needsTick = planNeedsTick(plan.data);
  // Editing a box drops the review of the earlier value so it can never be applied by mistake.
  const edit = (key: string, value: string) => { setDraft({ ...draft, [key]: value }); setReq(null); setAck(false); plan.reset(); apply.reset(); };
  if (!jail.settings_known) return <p className="mt-2 text-sm text-slate-400">The node could not read this jail's settings, so they are not changed from here.</p>;
  const ours = new Set(jail.settings_ours ?? []);
  return (
    <div className="mt-3 space-y-2">
      <p className="text-sm text-slate-400">Now: bans last {secondsText(jail.ban_seconds ?? 0)}, {jail.max_retry ?? 0} failures within {secondsText(jail.find_seconds ?? 0)}.</p>
      {SETTINGS.map((s) => (
        <div key={s.key} className="flex flex-wrap items-center gap-2 text-sm">
          <label className="w-56 text-slate-300">{s.label}
            <input aria-label={`${s.label} in ${jail.name}`} inputMode="numeric" value={draft[s.key] ?? ""} onChange={(e) => edit(s.key, e.target.value)}
              placeholder={`${s.value(jail) ?? ""} (${s.hint})`} className="ml-2 w-40 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100" />
          </label>
          <Button disabled={busy} onClick={() => start(jailSetRequest(jail.name, s.key, draft[s.key] ?? ""))}>Review</Button>
          {ours.has(s.key) && <Button variant="outline" disabled={busy} onClick={() => start(jailResetRequest(jail.name, s.key))}>Stop setting from here</Button>}
        </div>
      ))}
      {plan.error && <PlanError error={plan.error} />}
      {plan.data && (
        <>
          {needsTick && !plan.data.refused && (
            <label className="block text-sm text-slate-300"><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} /> I read the warning above and accept it</label>
          )}
          <ChangePlan plan={plan.data} busy={apply.isPending} blocked={needsTick && !ack}
            onApply={() => { if (req) { apply.mutate({ ...req, ack_risk: ack || undefined }); setAck(false); } }} />
        </>
      )}
      <ChangeOutcome result={apply.data} error={apply.error} />
    </div>
  );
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
      <JailSettings nodeId={nodeId} jail={jail} />
    </li>
  );
}

/** Ban or unban addresses by hand in the node's fail2ban jails. Each change is reviewed first and put back unless confirmed. */
export function Fail2banControls({ nodeId, data }: { nodeId: number; data?: SecurityFail2ban }) {
  if (!data?.installed || !data.active) return null;
  return (
    <Card title="Banned addresses and jail settings">
      {(data.jails?.length ?? 0) === 0 ? <Empty>fail2ban has no jails.</Empty> : <ul>{data.jails!.map((j) => <JailRow key={j.name} nodeId={nodeId} jail={j} />)}</ul>}
    </Card>
  );
}
