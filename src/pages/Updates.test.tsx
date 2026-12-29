import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import Updates from "./Updates";
import { RollbackConfirm } from "@/updates/ClusterRollbackCard";
import type { ClusterRollbackPlan, Rollout } from "@/updates/types";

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

  describe("putting the whole cluster back", () => {
    const k3sStep = { ...step, node: "s1", packages: false, k3s: true };
    const minor = (extra: Partial<Rollout> = {}): Rollout => ({
      id: "ro-1", status: "done", cluster: "home", cursor: 1, settings: { target_k3s: "v1.35.2+k3s1" },
      nodes: [{ step: k3sStep, phase: 8, changed: true, restore: { k3s_ref: "ro-1", k3s_version: "v1.34.12+k3s1" } }], ...extra,
    });

    it("is offered for a finished minor update", () => {
      const out = html([minor()]);
      expect(out).toContain("Put the whole cluster back");
      expect(out).toContain("Whatever changed in the cluster since is lost");
    });

    it("is not offered for a patch update, or to an operator", () => {
      expect(html([minor({ settings: { target_k3s: "v1.34.13+k3s1" } })])).not.toContain("Put the whole cluster back");
      role = "operator";
      const out = html([minor()]);
      role = "admin";
      expect(out).not.toContain("Put the whole cluster back");
    });

    it("shows a rollback that is running, without one-node Roll back buttons", () => {
      const out = html([minor({ minor_back: { phase: "running", restore: "s1", snapshot_unix: 1 } })]);
      expect(out).toContain("Putting the cluster back");
      expect(out).toContain("API is down");
      expect(out).not.toContain(">Roll back<");
    });

    it("says what is left when it stopped before any data moved, and when after", () => {
      const before = html([minor({ minor_back: { phase: "failed", restore: "s1", snapshot_unix: 1, err: "stop on s1: agent unreachable" } })]);
      expect(before).toContain("stop on s1: agent unreachable");
      expect(before).toContain("No data has been moved yet");
      expect(before).toContain("Cancel: start the stopped nodes again");
      const after = html([minor({ minor_back: { phase: "failed", restore: "s1", snapshot_unix: 1, moved: true, err: "restore on s1 failed" } })]);
      expect(after).toContain("cannot be cancelled");
      expect(after).toContain("Finish the rollback");
      expect(after).not.toContain("Cancel: start the stopped nodes again");
    });

    it("shows a rollback that finished", () => {
      const out = html([minor({ minor_back: { phase: "done", restore: "s1", snapshot_unix: 1767000000 } })]);
      expect(out).toContain("The cluster was put back");
      expect(out).not.toContain("Put the whole cluster back…");
    });
  });

  it("says so when there is no cluster to update", () => {
    expect(html([], [])).toContain("Create a cluster first");
  });
});

describe("the confirmation before the cluster is put back", () => {
  const plan: ClusterRollbackPlan = {
    cluster: "home", restore: "s1", snapshot_unix: 1767000000, snapshot_time: "2025-12-29T08:00:00Z", age_seconds: 3 * 3600, type_to_confirm: "home",
    version: "v1.34.12+k3s1", servers: ["s1", "s2", "s3"], workers: null,
    warnings: ["Everything that changed in it since then is lost.", "The cluster's API is down while this runs."],
  };
  const render = (p = plan) => renderToString(<RollbackConfirm plan={p} busy={false} onYes={() => {}} onNo={() => {}} />).split("<!-- -->").join("");

  it("shows the snapshot time and age, what is lost, and asks for the cluster's name; the button starts disabled", () => {
    const out = render();
    expect(out).toContain("2025-12-29T08:00:00Z");
    expect(out).toContain("3 hours ago");
    expect(out).toContain("Everything that changed in it since then is lost.");
    expect(out).toContain("The cluster&#x27;s API is down while this runs.");
    expect(out).toContain("Type the cluster&#x27;s name");
    expect(out).toMatch(/<button[^>]*disabled[^>]*>Put the cluster back/);
  });

  it("offers to finish a rollback that stopped after data moved", () => {
    const out = render({ ...plan, resuming: true });
    expect(out).toContain("Finish putting");
    expect(out).toContain("Finish the rollback");
  });
});
