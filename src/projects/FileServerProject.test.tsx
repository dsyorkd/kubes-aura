import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppStatus, PiNode } from "@/api/types";
import FileServerProject from "./FileServerProject";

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
}));

const node = { id: 1, name: "pi-a", ip_address: "10.0.0.1", status: "ready", memory: 4 * 1024 ** 3 } as unknown as PiNode;
const html = () => renderToString(<MemoryRouter><FileServerProject /></MemoryRouter>).split("<!-- -->").join("");

describe("FileServerProject", () => {
  beforeEach(() => {
    state.nodes = [node];
    state.status = undefined;
    state.deployError = null;
    auth.admin = true;
  });
  it("offers the setup form, with no guest access and files kept on removal", () => {
    const out = html();
    expect(out).toContain("Start the file server");
    expect(out).toContain("There is no guest access");
    expect(out).toContain("never deletes your files");
    expect(out).toContain("/var/lib/pi-agent/fileserver-files");
  });
  it("hides Start from people who are not admins", () => {
    auth.admin = false;
    const out = html();
    expect(out).not.toContain("Start the file server");
    expect(out).toContain("needs an admin account");
  });
  it("shows how to connect once running, without a password the page never saw", () => {
    state.status = { app: "fileserver", node_id: 1, phase: "running", endpoints: [{ name: "smb", port: 445, protocol: "tcp" }] } as AppStatus;
    const out = html();
    expect(out).toContain("smb://10.0.0.1/");
    expect(out).not.toContain("Your password");
  });
  it("keeps the lost-password help on the connect card, where it is found after a reload", () => {
    state.status = { app: "fileserver", node_id: 1, phase: "running", endpoints: [{ name: "smb", port: 445, protocol: "tcp" }] } as AppStatus;
    expect(html()).toContain("Lost the password? Remove the file server keeping its settings, then start it again");
  });
  it("says a node's agent is too old instead of showing the raw error", () => {
    state.deployError = new Error('unknown app "fileserver"');
    const out = html();
    expect(out).toContain("agent is too old for the file server");
    expect(out).not.toContain("unknown app");
    state.deployError = new Error("something else");
    expect(html()).toContain("something else");
  });
});
