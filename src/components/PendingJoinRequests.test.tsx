import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import PendingJoinRequests from "./PendingJoinRequests";
import type { JoinRequest } from "@/api/types";

vi.mock("@/auth/AuthContext", () => ({ useAuth: () => ({ can: () => true }) }));

const base: JoinRequest = {
  id: 1, code: "ABC-123", name: "pi-4", ip_address: "10.0.0.5", mac_address: "aa:bb:cc:00:00:01",
  remote_addr: "10.0.0.5", expires_at: "2099-01-01T00:00:00Z", created_at: "2026-12-24T00:00:00Z",
};

function html(requests: JoinRequest[], initialNotice = "") {
  const qc = new QueryClient();
  qc.setQueryData(["join-requests"], { requests, total: requests.length });
  const out = renderToString(<QueryClientProvider client={qc}><PendingJoinRequests initialNotice={initialNotice} /></QueryClientProvider>);
  return out.split("<!-- -->").join("").split("&quot;").join('"');
}

describe("PendingJoinRequests", () => {
  it("offers a plain Approve for a new machine", () => {
    const out = html([base]);
    expect(out).toContain("Approve");
    expect(out).not.toContain("Replace node");
  });

  it("asks for confirmation before replacing a node, with the button disabled until then", () => {
    const out = html([{ ...base, replaces_node: { id: 7, name: "pi-old", role: "worker", fingerprint_changed: false } }]);
    expect(out).toContain('already the node "pi-old"');
    expect(out).toContain("Replace the node");
    expect(out).toMatch(/<button[^>]*disabled[^>]*>Replace node/);
  });

  it("asks to move a node to a new MAC address when the request matches it only by name", () => {
    const out = html([{ ...base, replaces_node: { id: 7, name: "pi-07", role: "worker", fingerprint_changed: false, by_name: true, mac_address: "aa:bb:cc:00:01:07" } }]);
    expect(out).toContain("different MAC address");
    expect(out).toContain("Move the node");
    expect(out).not.toContain("with this machine");
    expect(out).toMatch(/<button[^>]*disabled[^>]*>Replace node/);
  });

  it("does not offer to replace a cluster server", () => {
    const out = html([{ ...base, replaces_node: { id: 7, name: "pi-1", role: "master", cluster_id: 2, fingerprint_changed: false } }]);
    expect(out).toContain("Remove it from the cluster first");
    expect(out).not.toContain("Replace the node");
    expect(out).toMatch(/<button[^>]*disabled[^>]*>Approve/);
  });

  it("keeps the certificate warning on screen after the only request was approved", () => {
    const out = html([], "The old certificate pinned for this node was removed.");
    expect(out).toContain('role="status"');
    expect(out).toContain("The old certificate pinned for this node was removed.");
    expect(out).toContain("Dismiss");
  });

  it("shows nothing when nobody is waiting and there is nothing to report", () => {
    expect(html([])).toBe("");
  });

  it("gives the confirmation a large tap target", () => {
    const out = html([{ ...base, replaces_node: { id: 7, name: "pi-old", role: "worker", fingerprint_changed: false } }]);
    expect(out).toContain("min-h-11");
  });
});
