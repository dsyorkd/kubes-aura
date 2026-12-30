import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import PodsTab from "./PodsTab";

vi.mock("@/auth/AuthContext", () => ({ useAuth: () => ({ can: () => true }) }));

const pod = (name: string, status: string) => ({ name, namespace: "d", phase: "", status, ready: "1/1", restarts: 0, node_name: "n1", pod_ip: "", containers: ["c"], created_at: "2026-01-01T00:00:00Z" });

describe("PodsTab", () => {
  it("summarises pods as running, starting and failing, above a searchable table", () => {
    const qc = new QueryClient();
    qc.setQueryData(["clusters", 1, "k8s", "pods", ""], [pod("a", "Running"), pod("b", "Running"), pod("c", "Pending"), pod("d", "CrashLoopBackOff")]);
    const out = renderToString(<QueryClientProvider client={qc}><PodsTab clusterId={1} namespace="" /></QueryClientProvider>).split("<!-- -->").join("");
    expect(out).toMatch(/Running<\/div><div[^>]*><span[^>]*>2</);
    expect(out).toMatch(/Failing<\/div><div[^>]*><span[^>]*>1</);
    expect(out).toContain('aria-label="Search"');
    expect(out).toContain("CrashLoopBackOff");
  });
});
