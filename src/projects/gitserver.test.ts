import { describe, expect, it } from "vitest";
import type { AppStatus } from "@/api/types";
import { GIT_DEFAULTS, failureHint, formProblems, settingsOf, sshClone, webUrl, type GitForm } from "./gitserver";

const ok: GitForm = { nodeId: 1, ...GIT_DEFAULTS, siteUrl: "", actions: false };
const running = { app: "gitea", node_id: 1, phase: "running", endpoints: [{ name: "web", port: 3030, protocol: "tcp" }, { name: "ssh", port: 2222, protocol: "tcp" }] } as AppStatus;

describe("git server form", () => {
  it("accepts the defaults and a site address", () => {
    expect(formProblems(ok)).toEqual([]);
    expect(formProblems({ ...ok, siteUrl: "http://git.lan:3030/" })).toEqual([]);
    expect(formProblems({ ...ok, siteUrl: "https://git.example.com" })).toEqual([]);
  });
  it("keeps Git's SSH off the node's own port, and the two ports apart", () => {
    expect(formProblems({ ...ok, sshPort: "22" }).join(" ")).toContain("node's own SSH port");
    expect(formProblems({ ...ok, sshPort: "3030" }).join(" ")).toContain("different");
    expect(formProblems({ ...ok, webPort: "80" })).not.toEqual([]);
  });
  it("refuses a port that would cut off a node service", () => {
    expect(formProblems({ ...ok, webPort: "6443" }).join(" ")).toContain("Kubernetes API");
  });
  it("refuses names Gitea keeps, odd names and addresses with more than a host", () => {
    for (const adminUser of ["admin", "Owner", "ab", "bad name"]) expect(formProblems({ ...ok, adminUser }), adminUser).not.toEqual([]);
    for (const siteUrl of ["ftp://git.lan/", "http://u:p@git.lan/", "http://git.lan/path", "http://git.lan/?x=1", "git.lan"]) expect(formProblems({ ...ok, siteUrl }), siteUrl).not.toEqual([]);
    expect(formProblems({ ...ok, adminEmail: "nope" })).not.toEqual([]);
    expect(formProblems({ ...ok, nodeId: 0 })).not.toEqual([]);
  });
  it("always sends the password, and the data choice only when given", () => {
    expect(settingsOf(ok, "Passw0rdPassw0rd")).toEqual({ web_port: "3030", ssh_port: "2222", admin_user: "owner", admin_email: "owner@example.com", admin_password: "Passw0rdPassw0rd" });
    expect(settingsOf(ok, "x".repeat(20))).not.toHaveProperty("actions");
    expect(settingsOf({ ...ok, actions: true }, "x".repeat(20))).toMatchObject({ actions: "true" });
    expect(settingsOf({ ...ok, siteUrl: "http://git.lan:3030/" }, "x".repeat(20), "reuse")).toMatchObject({ site_url: "http://git.lan:3030/", existing_data: "reuse" });
  });
  it("builds the addresses from what the node reports", () => {
    expect(webUrl("10.0.0.5", running)).toBe("http://10.0.0.5:3030/");
    expect(sshClone("10.0.0.5", "owner", "demo", running)).toBe("ssh://git@10.0.0.5:2222/owner/demo.git");
    expect(webUrl("10.0.0.5", { ...running, endpoints: [] })).toBeUndefined();
    expect(sshClone("10.0.0.5", "owner", "demo", { ...running, endpoints: [running.endpoints[0]] })).toBeUndefined();
  });
  it("explains the usual failures", () => {
    expect(failureHint("port is already allocated")).toContain("ports");
    expect(failureHint("could not make the administrator")).toContain("first account");
  });
});
