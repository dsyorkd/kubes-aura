// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import Clusters from "./Clusters";

vi.mock("@/auth/AuthContext", () => ({ useAuth: () => ({ can: () => true }) }));
vi.mock("@/api/client", async (orig) => {
  const real = await orig<typeof import("@/api/client")>();
  const cluster = { id: 1, name: "lab-ha", description: "", status: "active", version: "v1", master_endpoint: "" };
  return { ...real, api: { ...real.api, get: (path: string) => path.startsWith("/nodes") ? Promise.reject(new Error("the node list timed out")) : Promise.resolve({ clusters: [cluster], total: 1 }) } };
});
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("Clusters when the node list cannot be read", () => {
  it("does not show counts from an earlier, successful read as if they were current", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(["nodes"], { nodes: [{ id: 1, role: "master", cluster_id: 1 }], total: 1 }); // a stale copy, refetched on mount and failing
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(<QueryClientProvider client={qc}><MemoryRouter><Clusters /></MemoryRouter></QueryClientProvider>); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(host.querySelector('[role="status"]')?.textContent ?? "").toContain("Node counts are unavailable");
    expect(host.textContent).toMatch(/Nodes–/);
    expect(host.textContent).not.toMatch(/Nodes1/);
    await act(async () => root.unmount());
    host.remove();
  });

  it("says why the node counts are dashes and still shows the clusters", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(<QueryClientProvider client={qc}><MemoryRouter><Clusters /></MemoryRouter></QueryClientProvider>); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); }); // let both requests settle: the clusters arrive, the nodes fail
    expect(host.querySelector('[role="status"]')?.textContent ?? "").toContain("Node counts are unavailable right now (the node list timed out)");
    expect(host.textContent).toContain("lab-ha");
    expect(host.textContent).toMatch(/Nodes–/); // the count is a dash
    await act(async () => root.unmount());
    host.remove();
  });
});
