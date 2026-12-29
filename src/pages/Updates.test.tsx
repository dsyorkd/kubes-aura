import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import Updates from "./Updates";
import type { Rollout } from "@/updates/types";

let role = "admin";
vi.mock("@/auth/AuthContext", () => ({
  useAuth: () => ({ can: (min: string) => ({ viewer: 0, operator: 1, admin: 2 }[role]! >= ({ viewer: 0, operator: 1, admin: 2 }[min] ?? 9)) }),
}));

function html(rollouts: Rollout[], clusters = [{ id: 1, name: "home" }]) {
  const qc = new QueryClient();
  qc.setQueryData(["updates", "rollouts"], rollouts);
  qc.setQueryData(["clusters"], { clusters, total: clusters.length });
  const out = renderToString(<QueryClientProvider client={qc}><MemoryRouter><Updates /></MemoryRouter></QueryClientProvider>);
  return out.split("<!-- -->").join("");
}

const step = { node: "w1", packages: true, k3s: false, reboot: true, skip_kernel: false, irreversible: false, no_restore_point: false, needs_ask: null, no_rollback: null, reason: "" };

describe("Updates", () => {
  it("offers to plan an update when nothing is going", () => {
    const out = html([]);
    expect(out).toContain("Plan an update");
    expect(out).toContain("Security updates only");
    expect(out).toContain("Show the plan");
    expect(out).not.toContain("Update of home");
  });

  it("shows a running update with its nodes, and Pause and Stop for an admin", () => {
    const out = html([{ id: "ro-1", status: "running", cluster: "home", cursor: 0, settings: { scope: "security" }, nodes: [{ step, phase: 4, in_flight: "packages" }] }]);
    expect(out).toContain("Update of home");
    expect(out).toContain("Running");
    expect(out).toContain("Updating: packages");
    expect(out).toContain("Pause after this node");
    expect(out).toContain("Stop the update");
    expect(out).toContain("Security updates only");
    expect(out).not.toContain("Plan an update"); // one update at a time
  });

  it("shows why a paused update stopped and what to do", () => {
    const out = html([{ id: "ro-1", status: "paused", cluster: "home", cursor: 0, message: "w1: etcd member down. The node stays cordoned.", nodes: [{ step, phase: 4, err: "etcd member down", changed: true }] }]);
    expect(out).toContain("w1: etcd member down. The node stays cordoned.");
    expect(out).toContain("Resume");
    expect(out).toContain("Skip this node");
    expect(out).toContain("Roll back");
  });

  it("lets an ended update's changed node be kept as it is, and offers a new plan", () => {
    const out = html([{ id: "ro-1", status: "aborted", cluster: "home", cursor: 0, nodes: [{ step, phase: 5, changed: true }] }]);
    expect(out).toContain("Stopped");
    expect(out).toContain("Keep as it is");
    expect(out).toContain("Plan an update");
  });

  it("lets a finished update's changed node still be rolled back or kept", () => {
    const out = html([{ id: "ro-1", status: "done", cluster: "home", cursor: 1, nodes: [{ step, phase: 8, changed: true }] }]);
    expect(out).toContain("Finished");
    expect(out).toContain("Roll back");
    expect(out).toContain("Keep as it is");
    expect(out).toContain("until the node is updated again");
  });

  it("is read only for an operator", () => {
    role = "operator";
    const out = html([{ id: "ro-1", status: "paused", cluster: "home", cursor: 0, nodes: [{ step, phase: 4, changed: true }] }]);
    role = "admin";
    expect(out).toContain("Update of home");
    expect(out).not.toContain("Resume");
    expect(out).not.toContain("Roll back");
    expect(out).not.toContain("Stop the update");
  });

  it("says so when there is no cluster to update", () => {
    expect(html([], [])).toContain("Create a cluster first");
  });
});
