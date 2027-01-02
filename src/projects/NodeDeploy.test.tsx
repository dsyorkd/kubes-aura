import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PiNode } from "@/api/types";
import { appStatusQuery } from "@/api/hooks";
import NodeDeploy from "./NodeDeploy";
import { buildOf, stopWaiting } from "./buildState";
import { clearSetupHanded, dropAdminHandover, guardUnload, markSetupHanded, setupWasHanded } from "./setupFlag";
import { APPS_OF, limitDropped, partsFrom } from "./nodeBuild";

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

describe("NodeDeploy with WordPress already set up by the node", () => {
  const running = (message?: string) => html((qc) => {
    for (const app of APPS_OF.web) for (const n of [1, 2]) {
      const there = (app === "mariadb" && n === 2) || ((app === "wordpress" || app === "loadbalancer") && n === 1);
      qc.setQueryData(appStatusQuery(n, app).queryKey, {
        phase: there ? "running" : "not_deployed",
        endpoints: there ? [{ name: "web", port: app === "loadbalancer" ? 8085 : 8082, protocol: "tcp" }] : [],
        message: there && app === "wordpress" ? message : undefined,
      });
    }
  });
  beforeEach(() => { stopWaiting("web"); buildOf("web").shownAdminPassword = null; buildOf("web").setupDone = false; clearSetupHanded("web"); });

  it("after a reload with no password in memory, says what is true instead of asking to finish the setup", () => {
    markSetupHanded("web"); // what survives a reload; the password does not
    const out = running();
    expect(out).toContain("already set up");
    expect(out).toContain("remove the web server and its data and build again");
    expect(out).toContain("Open the site");
    expect(out).not.toContain("finish WordPress setup");
    expect(out).not.toContain("Finish the WordPress setup yourself");
  });
  it("still asks the owner to finish the setup when it was never handed over", () => {
    const out = running();
    expect(out).toContain("Open the site and finish WordPress setup");
    expect(out).toContain("Finish the WordPress setup yourself");
    expect(out).not.toContain("remove the web server and its data and build again");
  });
  it("leaves no way to lose the password unwarned: the browser is asked to confirm until it is saved", () => {
    const added: string[] = [];
    const removed: string[] = [];
    vi.stubGlobal("window", { addEventListener: (t: string) => added.push(t), removeEventListener: (t: string) => removed.push(t) });
    try {
      const stop = guardUnload();
      expect(added).toEqual(["beforeunload"]);
      stop();
      expect(removed).toEqual(["beforeunload"]);
    } finally { vi.unstubAllGlobals(); }
  });
  it("shows the password while the node says the setup went through", () => {
    const b = buildOf("web");
    b.shownAdminPassword = "AdminPass1234567890";
    b.setupDone = true;
    markSetupHanded("web");
    const out = running();
    expect(out).toContain("WordPress administrator password");
    expect(out).toContain("AdminPass1234567890");
  });
  it("hides the password box when the node says the setup failed or was taken", () => {
    const b = buildOf("web");
    b.shownAdminPassword = "AdminPass1234567890";
    b.setupDone = true;
    for (const message of ["The app is running but its first-time setup was not finished by Pi Controller: x. Finish it yourself right away.", "the site was already set up by someone else; check its administrators"]) {
      const out = running(message);
      expect(out).not.toContain("AdminPass1234567890");
      expect(out).not.toContain("WordPress administrator password");
      expect(out).toContain(message.slice(0, 30));
    }
  });
  it("forgets the password and the handed-over mark when an older agent set nothing up", () => {
    const b = buildOf("web");
    b.shownAdminPassword = "AdminPass1234567890";
    b.setupDone = true;
    markSetupHanded("web");
    dropAdminHandover(b, "web");
    expect(b.shownAdminPassword).toBeNull();
    expect(b.setupDone).toBe(false);
    expect(setupWasHanded("web")).toBe(false);
    expect(running()).not.toContain("AdminPass1234567890");
    expect(running()).toContain("Open the site and finish WordPress setup");
  });
});

describe("NodeDeploy memory limit", () => {
  beforeEach(() => stopWaiting("web"));
  const ready = (note?: string) => html((qc) => {
    for (const app of APPS_OF.web) for (const n of [1, 2]) {
      qc.setQueryData(appStatusQuery(n, app).queryKey, { phase: "not_deployed", endpoints: [], ...(n === 2 && note ? { memory_limit_note: note } : {}) });
    }
  });

  it("offers the field", () => {
    expect(ready()).toContain("Memory limit for each app");
  });
  it("names the node whose kernel will not enforce limits, and only that node", () => {
    const out = ready("This node's kernel has memory control switched off, so a memory limit is accepted but will not be enforced.");
    expect(out).toContain("n2:");
    expect(out).toContain("will not be enforced");
    expect(out).not.toContain("n1:");
  });
  it("says nothing when every node can enforce limits", () => {
    expect(ready()).not.toContain("will not be enforced");
  });
});

describe("NodeDeploy when an older agent left out the memory limit", () => {
  beforeEach(() => { stopWaiting("web"); limitDropped.clear(); });
  const building = () => {
    buildOf("web").pending = { parts: partsFrom(placed).parts, settings: {} as never };
    return html((qc) => { for (const app of APPS_OF.web) for (const n of [1, 2]) qc.setQueryData(appStatusQuery(n, app).queryKey, { phase: "not_deployed", endpoints: [] }); });
  };

  it("says so, naming the node, apart from the bind address note", () => {
    limitDropped.add("n2");
    const out = building();
    expect(out).toContain("n2 has an older agent, so the memory limit you typed was not applied there");
    expect(out).not.toContain("listen on every network interface");
  });
  it("says nothing when every agent took the limit", () => {
    expect(building()).not.toContain("memory limit you typed was not applied");
  });
});
