import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import Clusters from "./Clusters";

vi.mock("@/auth/AuthContext", () => ({ useAuth: () => ({ can: () => true }) }));

describe("Clusters", () => {
  it("makes the whole cluster card a link to the cluster", () => {
    const qc = new QueryClient();
    qc.setQueryData(["clusters"], { clusters: [{ id: 7, name: "home", description: "lab", status: "active" }], total: 1 });
    const out = renderToString(<QueryClientProvider client={qc}><MemoryRouter><Clusters /></MemoryRouter></QueryClientProvider>);
    const m = /<a[^>]*href="\/clusters\/7"[^>]*>(.*?)<\/a>/.exec(out);
    expect(m).not.toBeNull();
    expect(m![1]).toContain("home");
    expect(m![1]).toContain("lab");
  });

  const render = (clusters: unknown[], nodes?: unknown[]) => {
    const qc = new QueryClient();
    qc.setQueryData(["clusters"], { clusters, total: clusters.length });
    if (nodes) qc.setQueryData(["nodes"], { nodes, total: nodes.length });
    return renderToString(<QueryClientProvider client={qc}><MemoryRouter><Clusters /></MemoryRouter></QueryClientProvider>).replace(/<!-- -->/g, "");
  };
  const mixed = [
    { id: 1, name: "lab-ha", description: "", status: "active", version: "v1.34.1", ha: true, master_endpoint: "https://192.0.2.10:6443" },
    { id: 2, name: "zero-edge", description: "", status: "failed", status_message: "the install did not finish on zero-sensor", version: "v1.34.1", master_endpoint: "" },
    { id: 3, name: "amd-test", description: "", status: "provisioning", version: "", master_endpoint: "" },
  ];

  it("summarises the clusters and shows nodes, version and control plane on each card", () => {
    const out = render(mixed, [
      { id: 1, role: "master", cluster_id: 1 }, { id: 2, role: "master", cluster_id: 1 }, { id: 3, role: "master", cluster_id: 1 }, { id: 4, role: "worker", cluster_id: 1 },
    ]);
    expect(out).toContain("Healthy");
    expect(out).toContain("of 3 clusters");
    expect(out).toContain("Needs a look");
    expect(out).toMatch(/Nodes<\/dt><dd[^>]*>4<\/dd><dd[^>]*>3 servers/);
    expect(out).toContain("v1.34.1");
    expect(out).toContain("HA");
    expect(out).toContain("the install did not finish on zero-sensor"); // why it failed, on the card
    expect((out.match(/href="\/clusters\/\d"/g) ?? []).length).toBe(3); // one link per card, nothing nested
  });

  it("still lists clusters, with a dash for the node count, when the node list is not there", () => {
    const out = render(mixed);
    expect(out).toContain("lab-ha");
    expect(out).toMatch(/Nodes<\/dt><dd[^>]*>–<\/dd>/);
  });

  it("keeps the empty state, with no summary cards", () => {
    const out = render([]);
    expect(out).toContain("No clusters yet.");
    expect(out).not.toContain("Healthy");
  });

  it("shows 0 nodes, not a dash, when the node list loaded and the cluster has none", () => {
    const out = render(mixed, []);
    expect(out).toMatch(/Nodes<\/dt><dd[^>]*>0<\/dd><dd[^>]*>0 servers/);
    expect(out).not.toMatch(/Nodes<\/dt><dd[^>]*>–<\/dd>/);
  });
});
