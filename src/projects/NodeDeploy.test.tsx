import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PiNode } from "@/api/types";
import { appStatusQuery } from "@/api/hooks";
import NodeDeploy from "./NodeDeploy";
import { buildOf, stopWaiting } from "./buildState";
import { APPS_OF, partsFrom } from "./nodeBuild";

vi.mock("@/auth/AuthContext", () => ({ useAuth: () => ({ can: () => true }) }));

const node = (id: number, name: string) => ({ id, name, status: "ready", arch: "arm64" }) as unknown as PiNode;
const nodes = [node(1, "n1"), node(2, "n2")];
const placed = [
  { component: { role: "database" }, node: nodes[1] },
  { component: { role: "web server" }, node: nodes[0] },
  { component: { role: "load balancer" }, node: nodes[0] },
];
const plan = { ok: true, placed, summary: "" } as never;

function html(setup: (qc: QueryClient) => void) {
  const qc = new QueryClient({ defaultOptions: { queries: { retryOnMount: false, refetchOnMount: false } } });
  setup(qc);
  return renderToString(<QueryClientProvider client={qc}><NodeDeploy plan={plan} nodes={nodes} projectId="web" /></QueryClientProvider>).split("<!-- -->").join("");
}
const fail = (qc: QueryClient, nodeId: number, app: string, message: string) => {
  const q = qc.getQueryCache().build(qc, appStatusQuery(nodeId, app) as never);
  q.setState({ ...q.state, status: "error", error: new Error(message), fetchStatus: "idle" } as never);
};

describe("NodeDeploy waiting", () => {
  beforeEach(() => stopWaiting("web"));

  it("holds the build form until every node has answered", () => {
    const out = html(() => {});
    expect(out).toContain("Checking n1, n2");
    expect(out).not.toContain("Build it on these nodes");
  });

  it("says which node could not be reached and still offers the form", () => {
    const out = html((qc) => {
      for (const app of APPS_OF.web) { qc.setQueryData(appStatusQuery(1, app).queryKey, { phase: "not_deployed" }); fail(qc, 2, app, "connection refused"); }
    });
    expect(out).toContain("Could not check n2 (connection refused)");
  });

  it("offers a way out of a wait that removes nothing, and names an unreachable node", () => {
    const b = buildOf("web");
    b.pending = { parts: partsFrom(placed).parts, settings: {} as never };
    const out = html((qc) => { for (const app of APPS_OF.web) fail(qc, 2, app, "connection refused"); });
    expect(out.replace(/<[^>]+>/g, "|")).toContain("n2 can&#x27;t be reached: connection refused");
    expect(out).toContain("Stop waiting (removes nothing)");
    stopWaiting("web");
    expect(buildOf("web").pending).toBeNull();
    expect(buildOf("web").shownPassword).toBeNull();
  });
});
