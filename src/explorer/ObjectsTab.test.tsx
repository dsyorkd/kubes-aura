import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import ObjectsTab from "./ObjectsTab";
import EventsTab from "./EventsTab";
import { DEFAULT_KIND } from "./kinds";

let role = "admin";
vi.mock("@/auth/AuthContext", () => ({
  useAuth: () => ({ can: (min: string) => ({ viewer: 0, operator: 1, admin: 2 }[role]! >= ({ viewer: 0, operator: 1, admin: 2 }[min] ?? 9)) }),
}));

const types = [
  { group: "apps", version: "v1", resource: "deployments", kind: "Deployment", namespaced: true, verbs: ["get", "list"] },
  { group: "", version: "v1", resource: "pods", kind: "Pod", namespaced: true, verbs: ["get", "list"] },
];

function render(node: (qc: QueryClient) => JSX.Element, seed: (qc: QueryClient) => void) {
  const qc = new QueryClient();
  seed(qc);
  return renderToString(<QueryClientProvider client={qc}>{node(qc)}</QueryClientProvider>).split("<!-- -->").join("");
}

const seed = (qc: QueryClient) => {
  qc.setQueryData(["clusters", 1, "k8s", "types"], types);
  qc.setQueryData(["clusters", 1, "k8s", "objects", DEFAULT_KIND, ""], [{ name: "web", namespace: "default", created_at: "2026-01-01T00:00:00Z" }]);
};

describe("ObjectsTab", () => {
  it("lists objects of the chosen kind with the operations an admin may run", () => {
    role = "admin";
    const out = render(() => <ObjectsTab clusterId={1} namespace="" />, seed);
    expect(out).toContain("web");
    expect(out).toContain("Scale web");
    expect(out).toContain("Restart web");
    expect(out).toContain("Delete web");
    expect(out).toContain("YAML of web");
    expect(out).toContain("Deployment (apps)");
  });

  it("gives an operator YAML, scale and restart but no delete", () => {
    role = "operator";
    const out = render(() => <ObjectsTab clusterId={1} namespace="" />, seed);
    expect(out).toContain("Scale web");
    expect(out).not.toContain("Delete web");
  });

  it("gives a viewer a read-only list", () => {
    role = "viewer";
    const out = render(() => <ObjectsTab clusterId={1} namespace="" />, seed);
    expect(out).toContain("web");
    expect(out).not.toContain("Scale web");
    expect(out).not.toContain("YAML of web");
  });
});

describe("EventsTab", () => {
  it("shows warnings with their reason, newest first", () => {
    const out = render(() => <EventsTab clusterId={1} namespace="" />, (qc) => qc.setQueryData(["clusters", 1, "k8s", "events", ""], [
      { type: "Normal", reason: "Scheduled", message: "ok", object: "Pod/a", count: 1, last_seen: "2026-01-01T00:00:00Z", namespace: "x" },
      { type: "Warning", reason: "BackOff", message: "restarting", object: "Pod/b", count: 4, last_seen: "2026-01-02T00:00:00Z", namespace: "x" },
    ]));
    expect(out.indexOf("BackOff")).toBeLessThan(out.indexOf("Scheduled"));
    expect(out).toContain("Warning");
  });
});
