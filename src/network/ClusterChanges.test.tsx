import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { NetChange } from "@/api/types";
import ClusterChanges, { blockedNamespaces, clock, secondsLeft } from "./ClusterChanges";

const change = (o: Partial<NetChange>): NetChange => ({
  id: 1, cluster_id: 1, kind: "policy.add_deny_ingress", namespace: "shop", status: "confirmed", summary: "Block", before: "", after: "", warnings: [], created_at: "2027-01-02T12:00:00Z", ...o,
});

describe("ClusterChanges", () => {
  it("offers the change, says nothing happens until review, and leaves out what cannot be changed", () => {
    const html = renderToString(<QueryClientProvider client={new QueryClient()}><ClusterChanges clusterId={1} reachable /></QueryClientProvider>);
    expect(html).toContain("Block traffic into a namespace");
    expect(html).toContain("You review what would stop working first");
    expect(html).toContain("Review change");
    expect(html).not.toContain("kube-system");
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
