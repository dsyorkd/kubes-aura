import { useAccessControl, type AccessControlResponse, type AppArmorInfo, type SelinuxInfo } from "@/api/hooks";
import { Card, Empty, ErrorState } from "@/components/ui";
import { AgentTooOld, isAgentTooOld } from "./NodeSystem";

/** What is enforcing access rules, in words. */
export function activeText(a?: string, known = true): string {
  if (a === "selinux") return "SELinux is the active security module.";
  if (a === "apparmor") return "AppArmor is the active security module.";
  // "None is active" is said only when the node told us the kernel's list; otherwise it is not known.
  if (!known) return "Which security module is active could not be read.";
  return "No SELinux or AppArmor is active on this node.";
}

function SelinuxCard({ s }: { s: SelinuxInfo }) {
  const booleans = s.booleans ?? [];
  const denials = s.recent_denials ?? [];
  const ports = s.local_ports ?? [];
  return (
    <Card title="SELinux">
      <p className="text-sm text-slate-200">{`Mode now: ${s.mode || "unknown"}${s.config_mode ? ` · next boot: ${s.config_mode}` : ""}${s.policy_type ? ` · policy ${s.policy_type}` : ""}`}</p>
      {s.mode === "permissive" && <p className="text-sm text-amber-300">Permissive mode logs violations but does not block them.</p>}
      <p className="mt-2 text-sm text-slate-300">{!s.denials_known ? "Denials could not be counted (the audit log is not being written by a running auditd)." : `${s.denial_count ?? 0} access denials since boot.`}</p>
      {denials.length > 0 && <ul className="mt-1 space-y-1 font-mono text-xs text-slate-400">{denials.map((d, i) => <li key={i}>{d}</li>)}</ul>}
      <p className="mt-2 text-sm text-slate-300">Port labels added on this node</p>
      {!s.ports_known ? <p className="text-xs text-slate-400">They could not be read.</p> : ports.length === 0 ? <p className="text-xs text-slate-400">None.</p> : (
        <ul className="text-xs text-slate-300">{ports.map((p, i) => <li key={i} className="font-mono">{`${p.label} ${p.protocol} ${p.ports}`}</li>)}</ul>
      )}
      <p className="mt-2 text-sm text-slate-300">Booleans</p>
      {!s.booleans_known ? <p className="text-xs text-slate-400">They could not be read.</p> : booleans.length === 0 ? <p className="text-xs text-slate-400">None listed.</p> : (
        <ul className="grid gap-x-4 sm:grid-cols-2 text-xs">{booleans.map((b) => <li key={b.name} className="font-mono"><span className="text-slate-300">{b.name}</span>{b.on ? <span className="ml-2 text-emerald-300">on</span> : <span className="ml-2 text-slate-500">off</span>}</li>)}</ul>
      )}
      {s.truncated && <p className="mt-1 text-xs text-slate-500">One of the lists was cut short.</p>}
    </Card>
  );
}

function AppArmorCard({ a }: { a: AppArmorInfo }) {
  const profiles = a.profiles ?? [];
  return (
    <Card title="AppArmor">
      {!a.known ? <Empty>The profile list could not be read.</Empty> : (
        <>
          <p className="text-sm text-slate-200">{`${a.enforce_count ?? 0} enforcing · ${a.complain_count ?? 0} complain · ${a.other_count ?? 0} other`}</p>
          {profiles.length === 0 ? <Empty>No profiles are loaded.</Empty> : (
            <ul className="mt-1 text-xs">{profiles.map((p, i) => <li key={`${p.name}${i}`} className="font-mono"><span className="text-slate-300">{p.name}</span><span className={`ml-2 ${p.mode === "enforce" ? "text-emerald-300" : "text-amber-300"}`}>{p.mode}</span></li>)}</ul>
          )}
        </>
      )}
      {a.truncated && <p className="mt-1 text-xs text-slate-500">The profile list was cut short.</p>}
    </Card>
  );
}

export function AccessControlView({ data }: { data: AccessControlResponse }) {
  return (
    <div className="space-y-4">
      {(data.warnings ?? []).map((w) => <p key={w} className="text-sm text-amber-300">{w}</p>)}
      <Card title="Security modules">
        <p className="text-sm text-slate-200">{activeText(data.active, data.lsm_known === true)}</p>
        <p className="text-xs text-slate-400">{!data.lsm_known ? "The kernel's module list could not be read." : `Kernel modules: ${(data.lsms ?? []).join(", ") || "none"}`}</p>
      </Card>
      {data.selinux?.present && <SelinuxCard s={data.selinux} />}
      {data.apparmor?.present && <AppArmorCard a={data.apparmor} />}
      <p className="text-xs text-slate-500">This page only reads. Modes, booleans and profiles are not changed from here.</p>
    </div>
  );
}

export function AccessControlCard({ nodeId }: { nodeId: number }) {
  const q = useAccessControl(nodeId);
  if (q.isLoading) return <Card title="Access control"><Empty>Reading the access control state…</Empty></Card>;
  if (isAgentTooOld(q.error)) return <AgentTooOld />;
  if (q.error || !q.data) return <Card title="Access control"><ErrorState error={q.error ?? new Error("No answer")} /></Card>;
  return <AccessControlView data={q.data} />;
}
