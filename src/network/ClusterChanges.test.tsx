import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { NetChange } from "@/api/types";
import ClusterChanges, { blockedNamespaces, clock, secondsLeft } from "./ClusterChanges";

const change = (o: Partial<NetChange>): NetChange => ({
  id: 1, cluster_id: 1, kind: "policy.add_deny_ingress", namespace: "shop", status: "confirmed", summary: "Block", before: "", after: "", warnings: [], created_at: "2027-01-02T12:00:00Z", ...o,
});

describe("ClusterChanges", () => {
  it("offers the change and says nothing happens until review", () => {
    const html = renderToString(<QueryClientProvider client={new QueryClient()}><ClusterChanges clusterId={1} reachable /></QueryClientProvider>);
    expect(html).toContain("Block traffic into a namespace");
    expect(html).toContain("You review what would stop working first");
    expect(html).toContain("Review change");
  });
  it("offers ordinary namespaces and leaves out the cluster's own, and those already blocked", () => {
    const qc = new QueryClient();
    qc.setQueryData(["clusters", 1, "k8s", "namespaces"], ["kube-system", "kube-public", "kube-node-lease", "shop", "blog", "done"].map((name) => ({ name, status: "Active", created_at: "" })));
    qc.setQueryData(["clusters", 1, "network", "changes"], [change({ namespace: "done" })]);
    const html = renderToString(<QueryClientProvider client={qc}><ClusterChanges clusterId={1} reachable /></QueryClientProvider>);
    expect(html).toContain('<option value="shop">');
    expect(html).toContain('<option value="blog">');
    expect(html).not.toContain('value="kube-system"');
    expect(html).not.toContain('value="kube-public"');
    expect(html).not.toContain('value="kube-node-lease"');
    expect(html).not.toContain('<option value="done">');
    expect(html).toContain("Blocking traffic into");
  });
  it("disables every way to change the cluster while it cannot be reached, including stopping a block", () => {
    const qc = new QueryClient();
    qc.setQueryData(["clusters", 1, "network", "changes"], [change({ namespace: "done" })]);
    const html = renderToString(<QueryClientProvider client={qc}><ClusterChanges clusterId={1} reachable={false} /></QueryClientProvider>);
    expect(html).toMatch(/<button[^>]* disabled=""[^>]*>Stop blocking/);
  });
  it("disables Apply and Undo now for cached open changes while the cluster cannot be reached, but leaves Discard and Keep it, which only touch the record", () => {
    const render = (status: string) => {
      const qc = new QueryClient();
      qc.setQueryData(["clusters", 1, "network", "changes"], [change({ id: 9, status, confirm_by: new Date(Date.now() + 60_000).toISOString() } as never)]);
      return renderToString(<QueryClientProvider client={qc}><ClusterChanges clusterId={1} reachable={false} /></QueryClientProvider>);
    };
    expect(render("staged")).toMatch(/<button[^>]* disabled=""[^>]*>Apply/);
    expect(render("staged")).not.toMatch(/<button[^>]* disabled=""[^>]*>Discard/);
    expect(render("applied")).toMatch(/<button[^>]* disabled=""[^>]*>(<svg.*?<\/svg>)?Undo now/);
    expect(render("applied")).not.toMatch(/<button[^>]* disabled=""[^>]*>(<svg.*?<\/svg>)?Keep it/);
  });
  it("cannot be used while the cluster is away, and says why", () => {
    const html = renderToString(<QueryClientProvider client={new QueryClient()}><ClusterChanges clusterId={1} reachable={false} /></QueryClientProvider>);
    expect(html).toContain("cannot be reached right now");
    expect(html).toContain("disabled");
  });
  it("counts down to the deadline and never below zero", () => {
    const now = Date.parse("2027-01-02T12:00:00Z");
    expect(secondsLeft("2027-01-02T12:00:42Z", now)).toBe(42);
    expect(secondsLeft("2027-01-02T11:59:00Z", now)).toBe(0);
    expect(secondsLeft(undefined, now)).toBe(0);
    expect(clock(42)).toBe("0:42");
    expect(clock(605)).toBe("10:05");
  });
  it("lists the namespaces whose block was kept and is still in place, newest change first", () => {
    const changes = [
      change({ id: 5, namespace: "a", kind: "policy.remove_deny_ingress" }), // a was unblocked
      change({ id: 4, namespace: "b" }), // b kept
      change({ id: 3, namespace: "c", status: "reverted" }), // c undone by the timer
      change({ id: 2, namespace: "a" }), // older than a's removal
      change({ id: 1, namespace: "d", status: "applied" }), // d waits for a decision
    ];
    expect(blockedNamespaces(changes)).toEqual(["b"]);
  });
});
