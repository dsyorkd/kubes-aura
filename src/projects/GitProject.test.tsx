import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppStatus, PiNode } from "@/api/types";
import GitProject, { DELETE_WORDS, keepFresh } from "./GitProject";

const auth = { admin: true };
vi.mock("@/auth/AuthContext", () => ({ useAuth: () => ({ can: () => auth.admin }) }));
vi.mock("@tanstack/react-query", () => ({ useQueries: ({ queries }: { queries: unknown[] }) => queries.map(() => ({ data: state.status, isLoading: false })) }));
vi.mock("@/lib/sessionSecrets", () => ({ clearOnSignOut: () => {} }));

const state = { nodes: [] as PiNode[], status: undefined as AppStatus | undefined, deployError: null as Error | null };
vi.mock("@/api/hooks", () => ({
  useNodes: () => ({ data: { nodes: state.nodes }, isLoading: false, error: null }),
  appStatusQuery: (id: number, app: string) => ({ queryKey: ["s", id, app], queryFn: async () => state.status, initialData: state.status }),
  useDeployApp: () => ({ mutate: () => {}, isPending: false, error: state.deployError }),
  useRemoveApp: () => ({ mutate: () => {}, isPending: false, error: null }),
  useCIRunner: () => ({ data: { enabled: false, running: false }, isLoading: false, error: null }),
  useEnableCIRunner: () => ({ mutate: () => {}, isPending: false, error: null }),
  useDisableCIRunner: () => ({ mutate: () => {}, isPending: false, error: null }),
}));

const node = { id: 1, name: "pi-a", ip_address: "10.0.0.1", status: "ready", memory: 4 * 1024 ** 3 } as unknown as PiNode;
const html = () => renderToString(<MemoryRouter><GitProject /></MemoryRouter>).split("<!-- -->").join("");

describe("GitProject", () => {
  beforeEach(() => {
    state.nodes = [node];
    state.status = undefined;
    state.deployError = null;
    auth.admin = true;
  });
  it("offers the setup form, says sign-up is off and CI waits for a runner", () => {
    const out = html();
    expect(out).toContain("Start the Git server");
    expect(out).toContain("sign-up is off");
    expect(out).toContain("CI switched off");
    expect(out).toContain("Site address (optional)");
  });
  it("offers CI as a box that is off, and says what turning it on later takes", () => {
    const out = html();
    expect(out).toContain("Allow CI (Gitea Actions)");
    expect(out).toMatch(/type="checkbox"(?![^>]*checked)/);
    expect(out).toContain("remove the Git server keeping its repositories and start it again");
    expect(out).toContain("need CI turned on in their own settings");
  });
  it("says plainly that sign-ins are not encrypted unless the site address is https", () => {
    expect(html()).toContain("Sign-ins and passwords are not encrypted unless the site address starts with https://");
  });

  it("hides Start from people who are not admins", () => {
    auth.admin = false;
    const out = html();
    expect(out).not.toContain("Start the Git server");
    expect(out).toContain("needs an admin account");
  });
  it("once running links the page and the SSH clone address, and keeps repositories on removal", () => {
    state.status = { app: "gitea", node_id: 1, phase: "running", endpoints: [{ name: "web", port: 3030, protocol: "tcp" }, { name: "ssh", port: 2222, protocol: "tcp" }] } as AppStatus;
    const out = html();
    expect(out).toContain('href="http://10.0.0.1:3030/"');
    expect(out).toContain("ssh://git@10.0.0.1:2222/");
    expect(out).toContain("Remove the Git server");
    expect(out).not.toContain("Your administrator password");
    expect(DELETE_WORDS).toBe("delete repositories");
  });
  it("says a node's agent is too old for the Git server, and keeps the lost-password help for good", () => {
    state.deployError = new Error('unknown app "gitea"');
    expect(html()).toContain("agent is too old for the Git server");
    state.deployError = null;
    state.status = { app: "gitea", node_id: 1, phase: "running", endpoints: [{ name: "web", port: 3030, protocol: "tcp" }] } as AppStatus;
    expect(html()).toContain("Lost the password? Remove the Git server keeping its repositories");
  });
  it("shows the made password once running, but never when setup stopped between the two password steps", () => {
    const run = (message?: string) => {
      state.status = { app: "gitea", node_id: 1, phase: "running", message, endpoints: [{ name: "web", port: 3030, protocol: "tcp" }] } as AppStatus;
      return html();
    };
    keepFresh(1, "owner", "Made-Password-12345678");
    expect(run()).toContain("Made-Password-12345678");
    const message = "The app is running but its first-time setup was not finished by Pi Controller: could not set the password. Finish it yourself right away.";
    keepFresh(1, "owner", "Made-Password-12345678");
    const out = run(message);
    expect(out).not.toContain("Made-Password-12345678");
    expect(out).not.toContain("Your administrator password");
    expect(out).toContain("first account was not finished");
    expect(out).toContain("could not set the password");
  });
});
