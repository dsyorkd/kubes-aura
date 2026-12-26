import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CIRunnerStatus, PiNode } from "@/api/types";
import BuildJobs from "./BuildJobs";

const auth = { admin: true };
vi.mock("@/auth/AuthContext", () => ({ useAuth: () => ({ can: () => auth.admin }) }));

const state = { status: { enabled: false, running: false } as CIRunnerStatus, error: null as Error | null, enableError: null as Error | null, loading: false };
vi.mock("@/api/hooks", () => ({
  useCIRunner: () => ({ data: state.error ? undefined : state.status, isLoading: state.loading, error: state.error }),
  useEnableCIRunner: () => ({ mutate: () => {}, isPending: false, error: state.enableError }),
  useDisableCIRunner: () => ({ mutate: () => {}, isPending: false, error: null }),
}));

const git = { id: 1, name: "pi-git", ip_address: "10.0.0.1", architecture: "arm64" } as unknown as PiNode;
const build = { id: 2, name: "pi-build", ip_address: "10.0.0.2", architecture: "arm64" } as unknown as PiNode;
const old = { id: 3, name: "pi-zero", ip_address: "10.0.0.3", architecture: "armv7l" } as unknown as PiNode;
const html = (nodes = [git, build]) => renderToString(<BuildJobs nodes={nodes} gitNode={git} gitUrl="http://10.0.0.1:3030" />).split("<!-- -->").join("");

describe("BuildJobs", () => {
  beforeEach(() => {
    state.status = { enabled: false, running: false };
    state.error = null;
    state.enableError = null;
    state.loading = false;
    auth.admin = true;
  });
  it("is off by default, admin only, and picks a node other than the Git server first", () => {
    const out = html();
    expect(out).toContain("<strong>off</strong>");
    expect(out).toContain("Turn build jobs on");
    expect(out).toContain('value="http://10.0.0.1:3030"');
    expect(out).toMatch(/<option value="2" selected/);
    expect(out).toContain("(the Git server)");
    auth.admin = false;
    expect(html()).toBe("");
  });
  it("says plainly what jobs can and cannot reach and what is untried", () => {
    const out = html();
    expect(out).toContain("Jobs can look up names on your home network");
    expect(out).toContain("port 53 only");
    expect(out).toContain("fixed when jobs are turned on");
    expect(out).toContain("Anyone who can push to a repository this runner serves can run commands");
    expect(out).toContain("Not tried yet on real nodes, on Raspberry Pi OS or on 64-bit ARM nodes");
    expect(out).toContain("no build runner for 32-bit nodes");
  });
  it("says the Git server must have CI on, and what to do when it does not", () => {
    const out = html();
    expect(out).toContain("The Git server must have CI switched on");
    expect(out).toContain("remove the Git server keeping its repositories, then start it again with the box ticked");
    expect(out).toContain("turn on Actions in its own settings");
  });
  it("warns about plain http before the token is given, and shows the node's own warnings once on", () => {
    expect(html()).toContain("This address is plain http");
    state.status = { enabled: true, running: true, name: "pi-ci", git_url: "http://10.0.0.1:3030", warnings: ["The Git server is reached over plain http: sample warning"] };
    const out = html();
    expect(out).toContain("sample warning");
    expect(out).not.toContain("This address is plain http");
  });
  it("asks for the token in a password box and promises to keep no copy", () => {
    const out = html();
    expect(out).toMatch(/type="password"[^>]*autoComplete="off"|autoComplete="off"[^>]*type="password"/);
    expect(out).toContain("keeps no copy");
  });
  it("lists what stops a node from running builds, and refuses a 32-bit node", () => {
    state.status = { enabled: false, running: false, problems: ["podman is missing: install the podman package", "cgroups v2 is not in use here"] };
    const out = html();
    expect(out).toContain("cannot run build jobs safely yet");
    expect(out).toContain("podman is missing");
    const zero = renderToString(<BuildJobs nodes={[old, git]} gitNode={git} gitUrl="http://10.0.0.1:3030" />).split("<!-- -->").join("");
    expect(zero).toContain("looks like a 32-bit one (armv7l)");
    expect(zero).toMatch(/<button[^>]*disabled[^>]*>Turn build jobs on/);
  });
  it("shows a node that is on, with the name servers, and why the check fails", () => {
    state.status = { enabled: true, running: false, name: "pi-ci", git_url: "http://10.0.0.1:3030", version: "0.6.1", name_servers: "10.0.0.2,127.0.0.53", guard_error: "the node's name servers changed (the rules allow a, the node now lists b): turn build jobs off and on again" };
    const out = html();
    expect(out).toContain("The runner is not running.");
    expect(out).toContain("10.0.0.2,127.0.0.53");
    expect(out).toContain("fixed when jobs were turned on");
    expect(out).toContain("Build jobs are stopped on this node");
    expect(out).toContain("name servers changed");
    expect(out).toContain("Turn build jobs off");
    expect(out).not.toContain("Turn build jobs on");
  });
  it("says when a node's agent is too old", () => {
    state.error = new Error("This node's agent is too old for this view. Update the agent on the node.");
    expect(html()).toContain("agent is too old for build jobs");
  });
});
