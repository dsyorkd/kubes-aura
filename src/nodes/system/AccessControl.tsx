import { useState } from "react";
import { useAccessControl, useApplySystemChange, usePlanSystemChange, type AccessControlResponse, type AppArmorInfo, type AppArmorProfileInfo, type SelinuxInfo, type SystemChangeRequest } from "@/api/hooks";
import { Button, Card, Empty, ErrorState } from "@/components/ui";
import { AgentTooOld, ChangeOutcome, ChangePlan, PlanError, isAgentTooOld } from "./NodeSystem";

/**
 * What to send to put one AppArmor profile in complain or enforce mode. A name the node would refuse anyway
 * (blank, dash-led, odd characters) is not sent. The warning is acknowledged only when the person ticked it.
 */
export function appArmorRequest(action: "aa_complain" | "aa_enforce", name: string, ackRisk = false): SystemChangeRequest | null {
  if (!/^[A-Za-z0-9_.:+@/~][A-Za-z0-9_.:+@/~-]{0,199}$/.test(name) || name.includes("..")) return null;
  return { kind: "mac", mac_action: action, mac_name: name, ack_risk: ackRisk || undefined };
}

/** The one change a profile in this mode can be offered: enforcing ones can go to complain, complain ones back to enforce. */
export function appArmorOffer(mode?: string): { action: "aa_complain" | "aa_enforce"; label: (name: string) => string } | null {
  if (mode === "enforce") return { action: "aa_complain", label: () => "Put in complain mode" };
  if (mode === "complain") return { action: "aa_enforce", label: () => "Put back in enforce mode" };
  return null;
}

/** What to send to switch SELinux's running mode, or one boolean's running value (both last until the node restarts). */
export function selinuxRequest(action: "se_enforce" | "se_permissive" | "se_bool_on" | "se_bool_off", name = "", ackRisk = false): SystemChangeRequest | null {
  const isBool = action === "se_bool_on" || action === "se_bool_off";
  if (isBool ? !/^[A-Za-z0-9_]{1,100}$/.test(name) : name !== "") return null;
  return { kind: "mac", mac_action: action, ...(isBool ? { mac_name: name } : {}), ack_risk: ackRisk || undefined };
}

/** The one switch SELinux's running mode can be offered. Any mode other than the two is not switched from here. */
export function selinuxModeOffer(mode?: string): { action: "se_enforce" | "se_permissive"; label: string } | null {
  if (mode === "enforcing") return { action: "se_permissive", label: "Troubleshoot: permissive until restart" };
  if (mode === "permissive") return { action: "se_enforce", label: "Switch to enforcing until restart" };
  return null;
}

/** What the person is asked to tick, by the change: only the ones that start blocking ask. */
export function tickText(action?: string): string {
  if (action === "se_enforce") return "I read the warning above: a program or service that was only being logged may stop, and I have another way into this node if it stops answering. This has not been tried on a node with SELinux yet.";
  return "I read the warning above: a program that was only being watched may stop working once its rules are enforced.";
}

type MacChange = { start: (r: SystemChangeRequest | null) => void; busy: boolean; review: React.ReactNode };

/** Plan, tick, apply and outcome for one change at a time; `review` goes under the list that started it. */
function useMacChange(nodeId: number): MacChange {
  const plan = usePlanSystemChange(nodeId);
  const apply = useApplySystemChange(nodeId);
  const [req, setReq] = useState<SystemChangeRequest | null>(null);
  const [ack, setAck] = useState(false);
  const busy = plan.isPending || apply.isPending;
  const start = (r: SystemChangeRequest | null) => { if (!r) return; setReq(r); setAck(false); apply.reset(); plan.mutate(r); };
  const tick = (on: boolean) => {
    if (!req) return;
    setAck(on);
    const r = { ...req, ack_risk: on || undefined };
    setReq(r);
    plan.mutate(r);
  };
  const needsTick = !!plan.data?.needs_ack;
  const review = (
    <>
      {plan.error && <PlanError error={plan.error} />}
      {plan.data && (
        <>
          <ChangePlan plan={plan.data} busy={apply.isPending} blocked={needsTick && !ack} onApply={() => { if (req) apply.mutate(req); }} />
          {needsTick && !plan.data.refused && (
            <label className="mt-2 flex items-start gap-2 text-sm text-slate-300">
              <input type="checkbox" checked={ack} disabled={busy} onChange={(e) => tick(e.target.checked)} />
              <span>{tickText(req?.mac_action)}</span>
            </label>
          )}
        </>
      )}
      <ChangeOutcome result={apply.data} error={apply.error} />
    </>
  );
  return { start, busy, review };
}

/** What is enforcing access rules, in words. */
export function activeText(a?: string, known = true): string {
  if (a === "selinux") return "SELinux is the active security module.";
  if (a === "apparmor") return "AppArmor is the active security module.";
  // "None is active" is said only when the node told us the kernel's list; otherwise it is not known.
  if (!known) return "Which security module is active could not be read.";
  return "No SELinux or AppArmor is active on this node.";
}

function SelinuxBody({ s, change }: { s: SelinuxInfo; change?: MacChange }) {
  const modeOffer = change ? selinuxModeOffer(s.mode) : null;
  const booleans = s.booleans ?? [];
  const denials = s.recent_denials ?? [];
  const ports = s.local_ports ?? [];
  return (
    <Card title="SELinux">
      <p className="text-sm text-slate-200">{`Mode now: ${s.mode || "unknown"}${s.config_mode ? ` · next boot: ${s.config_mode}` : ""}${s.policy_type ? ` · policy ${s.policy_type}` : ""}`}</p>
      {s.mode === "permissive" && <p className="text-sm text-amber-300">Permissive mode logs violations but does not block them. It is for short-term troubleshooting, not a fix: read the denials below, give the program the label or boolean it needs, then switch back to enforcing.</p>}
      {s.mode === "enforcing" && change && <p className="text-xs text-slate-500">SELinux should stay on. Permissive mode is only for finding out whether SELinux is what blocks something, and it ends at the next restart.</p>}
      {change && modeOffer && <div className="mt-1"><Button variant="outline" disabled={change.busy} onClick={() => change.start(selinuxRequest(modeOffer.action))}>{modeOffer.label}</Button></div>}
      <p className="mt-2 text-sm text-slate-300">{!s.denials_known ? "Denials could not be counted (the audit log is not being written by a running auditd)." : `${s.denial_count ?? 0} access denials since boot.`}</p>
      {denials.length > 0 && <ul className="mt-1 space-y-1 font-mono text-xs text-slate-400">{denials.map((d, i) => <li key={i}>{d}</li>)}</ul>}
      <p className="mt-2 text-sm text-slate-300">Port labels added on this node</p>
      {!s.ports_known ? <p className="text-xs text-slate-400">They could not be read.</p> : ports.length === 0 ? <p className="text-xs text-slate-400">None.</p> : (
        <ul className="text-xs text-slate-300">{ports.map((p, i) => <li key={i} className="font-mono">{`${p.label} ${p.protocol} ${p.ports}`}</li>)}</ul>
      )}
      <p className="mt-2 text-sm text-slate-300">Booleans</p>
      {!s.booleans_known ? <p className="text-xs text-slate-400">They could not be read.</p> : booleans.length === 0 ? <p className="text-xs text-slate-400">None listed.</p> : (
        <ul className="grid gap-x-4 sm:grid-cols-2 text-xs">{booleans.map((b) => <li key={b.name} className="font-mono"><span className="text-slate-300">{b.name}</span>{b.on ? <span className="ml-2 text-emerald-300">on</span> : <span className="ml-2 text-slate-500">off</span>}{change && b.name && <button type="button" className="ml-2 text-indigo-300 underline disabled:opacity-50" disabled={change.busy} onClick={() => change.start(selinuxRequest(b.on ? "se_bool_off" : "se_bool_on", b.name))}>{b.on ? "turn off" : "turn on"}</button>}</li>)}</ul>
      )}
      {change && <p className="mt-2 text-xs text-slate-500">A switch made here lasts until the node restarts. The mode in /etc/selinux/config and permanent booleans are not changed.</p>}
      {change?.review}
      {s.truncated && <p className="mt-1 text-xs text-slate-500">One of the lists was cut short.</p>}
    </Card>
  );
}

function SelinuxCardWithChange({ s, nodeId }: { s: SelinuxInfo; nodeId: number }) {
  return <SelinuxBody s={s} change={useMacChange(nodeId)} />;
}

function SelinuxCard({ s, nodeId }: { s: SelinuxInfo; nodeId?: number }) {
  return nodeId === undefined ? <SelinuxBody s={s} /> : <SelinuxCardWithChange s={s} nodeId={nodeId} />;
}

function ProfileLine({ p, extra }: { p: AppArmorProfileInfo; extra?: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-2 font-mono">
      <span className="text-slate-300">{p.name}</span>
      <span className={p.mode === "enforce" ? "text-emerald-300" : "text-amber-300"}>{p.mode}</span>
      {extra}
    </li>
  );
}

/** The profile list with a button on each profile that can be switched, and the review of the change below it. */
function AppArmorProfiles({ nodeId, profiles }: { nodeId: number; profiles: AppArmorProfileInfo[] }) {
  const change = useMacChange(nodeId);
  return (
    <>
      <ul className="mt-1 text-xs">
        {profiles.map((p, i) => {
          const offer = appArmorOffer(p.mode);
          const r = offer && p.name ? appArmorRequest(offer.action, p.name) : null;
          return <ProfileLine key={`${p.name}${i}`} p={p} extra={offer && r && <Button variant="outline" disabled={change.busy} onClick={() => change.start(r)}>{offer.label(p.name ?? "")}</Button>} />;
        })}
      </ul>
      {change.review}
    </>
  );
}

function AppArmorCard({ a, nodeId }: { a: AppArmorInfo; nodeId?: number }) {
  const profiles = a.profiles ?? [];
  return (
    <Card title="AppArmor">
      {!a.known ? <Empty>The profile list could not be read.</Empty> : (
        <>
          <p className="text-sm text-slate-200">{`${a.enforce_count ?? 0} enforcing · ${a.complain_count ?? 0} complain · ${a.other_count ?? 0} other`}</p>
          {profiles.length === 0 ? <Empty>No profiles are loaded.</Empty> : nodeId === undefined
            ? <ul className="mt-1 text-xs">{profiles.map((p, i) => <ProfileLine key={`${p.name}${i}`} p={p} />)}</ul>
            : <AppArmorProfiles nodeId={nodeId} profiles={profiles} />}
          <p className="mt-2 text-xs text-slate-500">Complain mode logs what a profile would block without blocking it, so it is a safe way to find out what a program needs. If the node does not show the new mode afterwards, the switch is put back by itself.</p>
        </>
      )}
      {a.truncated && <p className="mt-1 text-xs text-slate-500">The profile list was cut short.</p>}
    </Card>
  );
}

export function AccessControlView({ data, nodeId }: { data: AccessControlResponse; nodeId?: number }) {
  return (
    <div className="space-y-4">
      {(data.warnings ?? []).map((w) => <p key={w} className="text-sm text-amber-300">{w}</p>)}
      <Card title="Security modules">
        <p className="text-sm text-slate-200">{activeText(data.active, data.lsm_known === true)}</p>
        <p className="text-xs text-slate-400">{!data.lsm_known ? "The kernel's module list could not be read." : `Kernel modules: ${(data.lsms ?? []).join(", ") || "none"}`}</p>
      </Card>
      {data.selinux?.present && <SelinuxCard s={data.selinux} nodeId={nodeId} />}
      {data.apparmor?.present && <AppArmorCard a={data.apparmor} nodeId={nodeId} />}
      <p className="text-xs text-slate-500">Port labels are only read here. SELinux modes and booleans (until restart) and AppArmor profile modes can be switched above.</p>
    </div>
  );
}

export function AccessControlCard({ nodeId }: { nodeId: number }) {
  const q = useAccessControl(nodeId);
  if (q.isLoading) return <Card title="Access control"><Empty>Reading the access control state…</Empty></Card>;
  if (isAgentTooOld(q.error)) return <AgentTooOld />;
  if (q.error || !q.data) return <Card title="Access control"><ErrorState error={q.error ?? new Error("No answer")} /></Card>;
  return <AccessControlView data={q.data} nodeId={nodeId} />;
}
