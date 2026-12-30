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
});
