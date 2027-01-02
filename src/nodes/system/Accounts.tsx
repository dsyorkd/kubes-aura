import { useState } from "react";
import { useAccounts, useApplySystemChange, usePlanSystemChange, type AccountGroup, type AccountUser, type AccountsResponse, type SystemChangeRequest } from "@/api/hooks";
import { Button, Card, Empty, ErrorState } from "@/components/ui";
import { DataGrid } from "@/components/display";
import { AgentTooOld, ChangeOutcome, ChangePlan, PlanError, isAgentTooOld } from "./NodeSystem";

type Action = NonNullable<SystemChangeRequest["account_action"]>;

/** What to send for one change to a user or group. A warning is acknowledged only when the person ticked the box. */
export function accountRequest(action: Action, f: { name: string; group?: string; shell?: string; comment?: string; groups?: string[]; sudo?: boolean }, ackRisk: boolean): SystemChangeRequest | null {
  const name = f.name.trim();
  if (!name) return null;
  const r: SystemChangeRequest = { kind: "account", account_action: action, account_name: name, ack_risk: ackRisk || undefined };
  if (action === "create_user") {
    r.account_comment = f.comment?.trim() || undefined;
    r.account_shell = f.shell || undefined;
    const groups = (f.groups ?? []).map((g) => g.trim()).filter(Boolean);
    if (groups.length) r.account_groups = groups;
    if (f.sudo) r.account_sudo = "yes";
  }
  if (action === "set_shell") { if (!f.shell) return null; r.account_shell = f.shell; }
  if (action === "add_to_group" || action === "remove_from_group") { if (!f.group?.trim()) return null; r.account_group = f.group.trim(); }
  if (action === "set_sudo") r.account_sudo = f.sudo ? "yes" : "no";
  return r;
}

/** True when the node refused the plan only until the person confirms it (powerful groups, sudo, deleting an account). */
export function needsConfirm(plan?: { refused?: string }): boolean {
  return !!plan?.refused && /confirm/i.test(plan.refused);
}

/** The same request with the person's confirmation for this plan only. */
export function withAck(r: SystemChangeRequest, ack: boolean): SystemChangeRequest {
  return { ...r, ack_risk: ack || undefined };
}

/** Splits "devs, ops" the way people type it. */
export function splitGroups(s: string): string[] {
  return s.split(/[\s,]+/).map((g) => g.trim()).filter(Boolean);
}

/** How a user's way of logging in reads, in plain words. */
export function passwordText(u: AccountUser): string {
  switch (u.password) {
    case "set": return "password";
    case "locked": return "password switched off";
    case "none": return "key only";
    case "empty": return "no password needed (unsafe)";
    default: return "not known";
  }
}

/** The one state word shown for a user. */
export function userState(u: AccountUser): string {
  if (u.disabled) return "disabled";
  if (u.system) return "system";
  if (!u.login) return "no login";
  return "active";
}

function UserRow({ u, data, canChange, onStart, hidden }: { u: AccountUser; data: AccountsResponse; canChange: boolean; onStart: (r: SystemChangeRequest | null) => void; hidden?: boolean }) {
  const [shell, setShell] = useState(u.shell ?? "");
  const [group, setGroup] = useState("");
  const editable = canChange && !u.system;
  const send = (action: Action, extra: { group?: string; shell?: string; sudo?: boolean } = {}) => onStart(accountRequest(action, { name: u.name, ...extra }, false));
  return (
    <li hidden={hidden} className="border-b border-slate-800 py-3 last:border-0" data-testid={`user-${u.name}`}>
      <p className="text-sm"><span className="font-mono text-slate-100">{u.name}</span>
        <span className="ml-2 text-slate-400">{u.uid ?? 0} · {userState(u)} · {passwordText(u)}{u.sudo ? " · sudo" : ""}</span></p>
      {(u.comment || u.home) && <p className="text-xs text-slate-500">{u.comment}{u.comment && u.home ? " · " : ""}{u.home}{u.home && !u.home_exists ? " (missing)" : ""}</p>}
      <p className="text-xs text-slate-400">Shell {u.shell || "none"} · groups {(u.groups ?? []).join(", ") || "none"}</p>
      {(u.warnings ?? []).map((w) => <p key={w} className="text-xs text-amber-300">{w}</p>)}
      {editable && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => send(u.disabled ? "enable_user" : "disable_user")}>{u.disabled ? "Enable" : "Disable"}</Button>
          {data.sudo_group && <Button variant="outline" onClick={() => send("set_sudo", { sudo: !u.sudo })}>{u.sudo ? "Remove sudo" : "Give sudo"}</Button>}
          {(data.shells?.length ?? 0) > 0 && (
            <>
              <select aria-label={`Shell for ${u.name}`} value={shell} onChange={(e) => setShell(e.target.value)} className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-slate-100">
                {!(data.shells ?? []).includes(shell) && <option value={shell}>{shell || "none"}</option>}
                {data.shells!.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <Button variant="outline" disabled={!shell || shell === u.shell} onClick={() => send("set_shell", { shell })}>Set shell</Button>
            </>
          )}
          <input aria-label={`Group for ${u.name}`} value={group} onChange={(e) => setGroup(e.target.value)} placeholder="group" className="w-28 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-slate-100" />
          <Button variant="outline" disabled={!group.trim()} onClick={() => send("add_to_group", { group })}>Add to group</Button>
          <Button variant="outline" disabled={!group.trim()} onClick={() => send("remove_from_group", { group })}>Remove from group</Button>
          <Button variant="outline" onClick={() => send("delete_user")}>Delete…</Button>
        </div>
      )}
    </li>
  );
}

function GroupRow({ g, canChange, onStart }: { g: AccountGroup; canChange: boolean; onStart: (r: SystemChangeRequest | null) => void }) {
  const members = [...(g.members ?? []), ...(g.primary_of ?? [])];
  return (
    <li className="flex flex-wrap items-center gap-2 border-b border-slate-800 py-2 text-sm last:border-0">
      <span className="font-mono text-slate-100">{g.name}</span><span className="text-slate-500">{g.gid ?? 0}</span>
      <span className="text-slate-400">{members.length ? members.join(", ") : "no members"}</span>
      {canChange && !g.system && <Button variant="outline" onClick={() => onStart(accountRequest("delete_group", { name: g.name }, false))}>Delete…</Button>}
    </li>
  );
}

/** Users and groups of a node, with each change reviewed on the node before it is made. */
export function AccountsView({ nodeId, data }: { nodeId: number; data: AccountsResponse }) {
  const plan = usePlanSystemChange(nodeId);
  const apply = useApplySystemChange(nodeId);
  const [req, setReq] = useState<SystemChangeRequest | null>(null);
  const [ack, setAck] = useState(false); // belongs to the plan in front of the person: every new change starts unticked
  const [name, setName] = useState("");
  const [comment, setComment] = useState("");
  const [shell, setShell] = useState("");
  const [groups, setGroups] = useState("");
  const [sudo, setSudo] = useState(false);
  const [groupName, setGroupName] = useState("");
  const canChange = !!data.can_change;
  const start = (r: SystemChangeRequest | null) => {
    if (!r) return;
    const fresh = withAck(r, false);
    setAck(false); setReq(fresh); apply.reset(); plan.mutate(fresh);
  };
  const confirmPlan = (on: boolean) => {
    if (!req) return;
    const next = withAck(req, on);
    setAck(on); setReq(next); plan.mutate(next);
  };
  const users = data.users ?? [];
  return (
    <div className="space-y-4">
      <Card title="Users">
        <p className="text-sm text-slate-400">Accounts are changed on the node with its own tools. A change that would leave no one able to log in with sudo and a working key is refused, and a change that is not confirmed is put back.</p>
        {!data.known && <p className="mt-2 text-sm text-amber-300">The node's user list could not be read.</p>}
        {data.known && !canChange && <p className="mt-2 text-sm text-amber-300">This node does not have the tools to change accounts (useradd, usermod, userdel, groupadd, groupdel, gpasswd), so they are only listed.</p>}
        {(data.warnings ?? []).map((w) => <p key={w} className="mt-2 text-sm text-amber-300">{w}</p>)}
        {users.length === 0 ? <Empty>No users were listed.</Empty> : (
          <div className="mt-2">
            <DataGrid rows={users} rowKey={(u) => u.name} pageSize={20} empty="No user matches."
              searchText={(u) => [u.name, u.comment, u.home, u.shell, ...(u.groups ?? [])].filter(Boolean).join(" ")}
              filters={[{ label: "State", pick: userState }, { label: "Shell", pick: (u) => u.shell || "none" }]}
              columns={[
                { header: "User id", sort: (u) => u.uid ?? 0, cell: () => null }, // first, so the list opens in the order the node keeps it
                { header: "Name", sort: (u) => u.name, cell: () => null },
                { header: "State", sort: userState, cell: () => null },
              ]}
              renderRow={(u, hidden) => <UserRow key={u.name} u={u} data={data} canChange={canChange} onStart={start} hidden={hidden} />} />
          </div>
        )}
        {data.truncated && <p className="mt-2 text-xs text-slate-500">The list was cut short.</p>}
        {plan.error && <PlanError error={plan.error} />}
        {plan.data && <ChangePlan plan={plan.data} busy={apply.isPending} onApply={() => { if (req) { apply.mutate(req); setAck(false); } }} />}
        {plan.data && (needsConfirm(plan.data) || ack) && (
          <label className="mt-2 flex items-center gap-2 text-sm text-amber-300">
            <input type="checkbox" checked={ack} disabled={plan.isPending} onChange={(e) => confirmPlan(e.target.checked)} /> I read the warning for this change and accept it
          </label>
        )}
        <ChangeOutcome result={apply.data} error={apply.error} />
      </Card>
      {canChange && (
        <Card title="Add a user">
          <p className="text-sm text-slate-400">The new user has no password. Add its key from the SSH section, then it can log in.</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input aria-label="New user name" value={name} onChange={(e) => setName(e.target.value)} placeholder="name" className="w-32 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-slate-100" />
            <input aria-label="Full name" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="full name (optional)" className="w-44 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-slate-100" />
            <select aria-label="Shell for the new user" value={shell} onChange={(e) => setShell(e.target.value)} className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-slate-100">
              <option value="">default shell</option>
              {(data.shells ?? []).map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <input aria-label="Groups for the new user" value={groups} onChange={(e) => setGroups(e.target.value)} placeholder="groups, comma separated" className="w-48 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-slate-100" />
            {data.sudo_group && <label className="flex items-center gap-1 text-sm text-slate-300"><input type="checkbox" checked={sudo} onChange={(e) => setSudo(e.target.checked)} /> sudo</label>}
            <Button disabled={!name.trim() || plan.isPending || apply.isPending}
              onClick={() => start(accountRequest("create_user", { name, comment, shell, groups: splitGroups(groups), sudo }, false))}>Review</Button>
          </div>
        </Card>
      )}
      <Card title="Groups">
        {(data.groups?.length ?? 0) === 0 ? <Empty>No groups were listed.</Empty> : <ul>{data.groups!.map((g) => <GroupRow key={g.name} g={g} canChange={canChange} onStart={start} />)}</ul>}
        {canChange && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input aria-label="New group name" value={groupName} onChange={(e) => setGroupName(e.target.value)} placeholder="new group" className="w-36 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-slate-100" />
            <Button disabled={!groupName.trim() || plan.isPending || apply.isPending} onClick={() => start(accountRequest("create_group", { name: groupName }, false))}>Review</Button>
          </div>
        )}
      </Card>
    </div>
  );
}

export function AccountsCard({ nodeId }: { nodeId: number }) {
  const q = useAccounts(nodeId);
  if (q.isLoading) return <Card title="Users"><Empty>Reading the users and groups…</Empty></Card>;
  if (isAgentTooOld(q.error)) return <AgentTooOld />;
  if (q.error || !q.data) return <Card title="Users"><ErrorState error={q.error ?? new Error("No answer")} /></Card>;
  return <AccountsView nodeId={nodeId} data={q.data} />;
}
