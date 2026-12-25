import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AccountsResponse } from "@/api/hooks";
import { AccountsView, accountRequest, needsConfirm, passwordText, splitGroups, userState, withAck } from "./Accounts";

const data: AccountsResponse = {
  known: true, can_change: true, sudo_group: "sudo", shells: ["/bin/bash", "/usr/sbin/nologin"],
  users: [
    { name: "root", uid: 0, gid: 0, home: "/root", shell: "/bin/bash", groups: ["root"], password: "locked", login: true, home_exists: true },
    { name: "ana", uid: 1000, gid: 1000, comment: "Ana Lyst", home: "/home/ana", shell: "/bin/bash", groups: ["ana", "sudo"], password: "none", login: true, sudo: true, home_exists: true },
    { name: "olga", uid: 1001, gid: 1001, home: "/home/olga", shell: "/bin/bash", groups: ["olga"], password: "set", login: true, disabled: true, home_exists: false, warnings: ["has a password and a key"] },
    { name: "daemon", uid: 1, gid: 1, shell: "/usr/sbin/nologin", groups: ["daemon"], password: "locked", system: true },
  ],
  groups: [{ name: "sudo", gid: 27, members: ["ana"] }, { name: "devs", gid: 1002 }, { name: "daemon", gid: 1, system: true }],
};
const html = (d: AccountsResponse) => renderToString(<QueryClientProvider client={new QueryClient()}><AccountsView nodeId={1} data={d} /></QueryClientProvider>);

describe("users and groups", () => {
  it("builds each request and acknowledges a warning only when it was ticked", () => {
    expect(accountRequest("create_user", { name: " ana ", comment: "Ana Lyst", shell: "/bin/bash", groups: ["devs", " "], sudo: true }, true))
      .toEqual({ kind: "account", account_action: "create_user", account_name: "ana", account_comment: "Ana Lyst", account_shell: "/bin/bash", account_groups: ["devs"], account_sudo: "yes", ack_risk: true });
    expect(accountRequest("delete_user", { name: "olga" }, false)).toEqual({ kind: "account", account_action: "delete_user", account_name: "olga", ack_risk: undefined });
    expect(accountRequest("set_sudo", { name: "ana", sudo: false }, false)).toMatchObject({ account_sudo: "no" });
    expect(accountRequest("add_to_group", { name: "ana", group: " devs " }, false)).toMatchObject({ account_group: "devs" });
    expect(accountRequest("add_to_group", { name: "ana", group: " " }, false)).toBeNull();
    expect(accountRequest("set_shell", { name: "ana" }, false)).toBeNull();
    expect(accountRequest("create_user", { name: " " }, false)).toBeNull();
    expect(accountRequest("create_user", { name: "x" }, false)?.account_sudo).toBeUndefined();
  });
  it("asks for a confirmation only for the plan the node refused until it is given, and never carries one over", () => {
    expect(needsConfirm({ refused: "sudo lets the account run anything as root. Read the warning and confirm it" })).toBe(true);
    expect(needsConfirm({ refused: "there is no group named devs" })).toBe(false);
    expect(needsConfirm({})).toBe(false);
    const first = withAck(accountRequest("set_sudo", { name: "ana", sudo: true }, false)!, true);
    expect(first.ack_risk).toBe(true);
    const second = withAck(accountRequest("delete_user", { name: "olga" }, false)!, false);
    expect(second.ack_risk).toBeUndefined();
  });
  it("has no standing confirmation box on the page", () => {
    expect(html(data)).not.toContain("I accept the warnings");
    expect(html(data)).not.toContain("accept it");
  });
  it("reads groups the way people type them", () => {
    expect(splitGroups("devs, ops  web,")).toEqual(["devs", "ops", "web"]);
  });
  it("says how a user logs in and what state it is in", () => {
    expect(passwordText(data.users![1])).toBe("key only");
    expect(passwordText(data.users![2])).toBe("password");
    expect(passwordText({ ...data.users![0], password: "empty" })).toContain("unsafe");
    expect(userState(data.users![2])).toBe("disabled");
    expect(userState(data.users![3])).toBe("system");
    expect(userState(data.users![1])).toBe("active");
  });
  it("lists users with their groups and warnings, and offers changes only for real users", () => {
    const h = html(data);
    expect(h).toContain("Ana Lyst");
    expect(h).toContain("has a password and a key");
    expect(h).toContain("Remove sudo");
    expect(h).toContain("Enable");
    expect(h).toContain("Add a user");
    expect(h).toContain("no members");
    const daemon = h.slice(h.indexOf('data-testid="user-daemon"'));
    expect(daemon.slice(0, daemon.indexOf("</li>"))).not.toContain("Disable");
  });
  it("only lists when the node lacks the tools or could not be read", () => {
    const ro = html({ ...data, can_change: false });
    expect(ro).toContain("does not have the tools");
    expect(ro).not.toContain("Add a user");
    expect(ro).not.toContain("Delete…");
    expect(html({ known: false })).toContain("could not be read");
  });
  it("shows uid and gid 0 for root, which the node leaves out", () => {
    const h = html({ known: true, users: [{ name: "root" }], groups: [{ name: "root" }] });
    expect(h).toContain('text-slate-400">0<!-- --> · ');
    expect(h).toContain('<span class="text-slate-500">0</span>');
  });
});
