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

describe("NodeDeploy with data left from an earlier build", () => {
  beforeEach(() => stopWaiting("web"));

  const withPending = () => {
    const b = buildOf("web");
    b.pending = { parts: partsFrom(placed).parts, settings: {} as never };
    return b;
  };
  const seen = () => html((qc) => { for (const app of APPS_OF.web) for (const n of [1, 2]) qc.setQueryData(appStatusQuery(n, app).queryKey, { phase: "not_deployed", endpoints: [] }); });

  it("asks for a choice, naming the part, and offers both ways", () => {
    withPending().refused.add("mariadb-1");
    const out = seen();
    expect(out).toContain("database on n2");
    expect(out).toContain("Reuse the data");
    expect(out).toContain("Move it aside and start fresh");
  });
  it("stops asking once a choice is made", () => {
    const b = withPending();
    b.refused.add("mariadb-1");
    b.dataChoice = "move_aside";
    expect(seen()).not.toContain("Move it aside and start fresh");
  });
  it("forgets the choice with the build", () => {
    const b = withPending();
    b.refused.add("mariadb-1");
    b.dataChoice = "reuse";
    stopWaiting("web");
    expect(buildOf("web").refused.size).toBe(0);
    expect(buildOf("web").dataChoice).toBeNull();
  });
});

describe("NodeDeploy with a database and no web server", () => {
  beforeEach(() => stopWaiting("web"));
  const seen = (dbRunning = true) => html((qc) => {
    for (const app of APPS_OF.web) for (const n of [1, 2]) {
      const there = dbRunning && app === "mariadb" && n === 2;
      qc.setQueryData(appStatusQuery(n, app).queryKey, { phase: there ? "running" : "not_deployed", endpoints: [] });
    }
  });

  it("lets a build interrupted by a reload be finished, asking for the password again", () => {
    const out = seen();
    expect(out).toContain("The web server was not started");
    expect(out).toContain("Add the web server");
    expect(out).toContain("Database password");
  });
  it("shows nothing of the kind when there is no database", () => {
    expect(seen(false)).not.toContain("The web server was not started");
  });
});
