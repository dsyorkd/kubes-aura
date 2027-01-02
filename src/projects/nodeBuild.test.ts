import { describe, expect, it } from "vitest";
import type { AppStatus, PiNode } from "@/api/types";
import { PROJECTS, layoutComponents } from "./catalog";
import { buildProblems, memoryLimitProblem, monitoringBuildProblems, monitoringParts, nextStep, nodesTouched, partsFrom, removalOrder, settingsFor, siteUrl, webOnlySettings, withoutBindAddress, withoutMemoryLimit, withoutSetupSettings, withoutUnsupported, type BuildSettings, type NodePart, type PartApp, type Phases } from "./nodeBuild";
import { planOnNodes } from "./placement";

const GB = 1024 ** 3;
const node = (id: number) => ({ id, name: `n${id}`, ip_address: `10.0.0.${id}`, memory: 3.7 * GB, status: "ready" } as PiNode);
const project = PROJECTS.find((p) => p.id === "web-db-lb")!;
const layout = (id: string) => project.layouts!.find((l) => l.id === id)!;
const nodes = [1, 2, 3, 4, 5].map(node);
const four = partsFrom(planOnNodes(layoutComponents(project, layout("four")), nodes).placed).parts;
const s: BuildSettings = { database: "app", user: "app", password: "longenough", replPassword: "replpass12", webPort: "8082", lbPort: "8085" };

describe("partsFrom", () => {
  it("names each part and keeps one node each", () => {
    expect(four.map((p) => [p.key, p.app])).toEqual([["loadbalancer-1", "loadbalancer"], ["wordpress-1", "wordpress"], ["wordpress-2", "wordpress"], ["mariadb-1", "mariadb"]]);
    expect(new Set(four.map((p) => p.node.id)).size).toBe(4);
  });
  it("builds a primary and a replica when the layout has two databases", () => {
    const five = partsFrom(planOnNodes(layoutComponents(project, layout("five")), nodes).placed);
    expect(five.problem).toBeUndefined();
    expect(five.parts.filter((p) => p.app === "mariadb").map((p) => p.label)).toEqual(["database (primary)", "database (replica)"]);
  });
  it("refuses three databases", () => {
    const placed = [1, 2, 3, 4].map((i) => ({ component: { role: i < 4 ? "database" : "web server" }, node: nodes[i - 1] }));
    expect(partsFrom(placed).problem).toMatch(/one database, or two/);
  });
});

describe("nextStep", () => {
  const ph = (o: Phases) => o;
  it("starts with the database", () => {
    const st = nextStep(four, ph({}));
    expect(st).toMatchObject({ kind: "deploy" });
    expect((st as { parts: { app: string }[] }).parts.map((p) => p.app)).toEqual(["mariadb"]);
  });
  it("waits while the database installs", () => expect(nextStep(four, ph({ "mariadb-1": "deploying" })).kind).toBe("wait"));
  it("starts every web server once the database runs", () => {
    const st = nextStep(four, ph({ "mariadb-1": "running" }));
    expect((st as { parts: { key: string }[] }).parts.map((p) => p.key)).toEqual(["wordpress-1", "wordpress-2"]);
  });
  it("starts the load balancer only when every web server runs", () => {
    const some = nextStep(four, ph({ "mariadb-1": "running", "wordpress-1": "running", "wordpress-2": "deploying" }));
    expect(some.kind).toBe("wait");
    const all = nextStep(four, ph({ "mariadb-1": "running", "wordpress-1": "running", "wordpress-2": "running" }));
    expect((all as { parts: { app: string }[] }).parts.map((p) => p.app)).toEqual(["loadbalancer"]);
  });
  it("is done when everything runs, and stops at a failure", () => {
    expect(nextStep(four, ph(Object.fromEntries(four.map((p) => [p.key, "running"])))).kind).toBe("done");
    expect(nextStep(four, ph({ "mariadb-1": "failed" }))).toMatchObject({ kind: "failed", part: { key: "mariadb-1" } });
  });
});

describe("memory limit", () => {
  const db = () => four.find((p) => p.app === "mariadb")!;
  it("is only sent when the person typed one", () => {
    expect(settingsFor(db(), four, s)).not.toHaveProperty("memory_limit");
    expect(settingsFor(db(), four, { ...s, memoryLimit: " 512m " })).toMatchObject({ memory_limit: "512m" });
    expect(settingsFor(db(), four, { ...s, memoryLimit: "none" })).toMatchObject({ memory_limit: "none" });
  });
  it("is checked the way the agent checks it", () => {
    for (const ok of ["", "512m", "2g", "none"]) expect(memoryLimitProblem(ok)).toBeNull();
    for (const bad of ["0m", "512", "2G", "1.5g", "-1m", "512 m", "12345678m"]) expect(memoryLimitProblem(bad)).not.toBeNull();
    expect(buildProblems({ ...s, memoryLimit: "lots" })).toHaveLength(1);
    expect(settingsFor(db(), four, { ...s, memoryLimit: "lots" })).not.toHaveProperty("memory_limit");
  });
});

describe("withoutMemoryLimit", () => {
  const both = { bind_address: "10.0.0.2", memory_limit: "512m", port: "8082" };
  it("drops only the memory limit when an older agent does not know it", () => {
    expect(withoutMemoryLimit(both, new Error("unknown setting \"memory_limit\""))).toEqual({ bind_address: "10.0.0.2", port: "8082" });
  });
  it("leaves other errors and requests without a limit alone", () => {
    expect(withoutMemoryLimit(both, new Error("unknown setting bind_address"))).toBeNull();
    expect(withoutMemoryLimit({ port: "1" }, new Error("unknown setting memory_limit"))).toBeNull();
    expect(withoutMemoryLimit(both, new Error("connection refused"))).toBeNull();
  });
});

describe("withoutUnsupported", () => {
  const unknown = (name: string) => new Error(`unknown setting "${name}"`);
  const all = { admin_password: "p", admin_user: "admin", memory_limit: "512m", bind_address: "10.0.0.2", web_port: "8082" };

  it("removes one feature per attempt, so an agent older in several ways is retried until it accepts", () => {
    let settings: Record<string, string> = all;
    const order: string[] = [];
    // An agent that predates all three refuses them one after another, whichever the request still carries first.
    for (const refusal of ["admin_password", "memory_limit", "bind_address"]) {
      const next = withoutUnsupported(settings, unknown(refusal));
      expect(next).not.toBeNull();
      order.push(next!.dropped);
      settings = next!.settings;
    }
    expect(order).toEqual(["setup", "memory", "bind"]);
    expect(settings).toEqual({ web_port: "8082" });
  });
  it("works in the other order too: memory refused first, then the setup settings", () => {
    const first = withoutUnsupported(all, unknown("memory_limit"))!;
    expect(first.dropped).toBe("memory");
    const second = withoutUnsupported(first.settings, unknown("admin_password"))!;
    expect(second.dropped).toBe("setup");
    expect(second.settings).toEqual({ bind_address: "10.0.0.2", web_port: "8082" });
  });
  it("gives up on an error about something else", () => {
    expect(withoutUnsupported(all, new Error("connection refused"))).toBeNull();
  });
});

describe("settingsFor", () => {
  const by = (app: string) => four.find((p) => p.app === app)!;
  it("points the web servers at the database", () => {
    const db = by("mariadb").node.ip_address;
    expect(settingsFor(four.find((p) => p.key === "wordpress-1")!, four, s)).toMatchObject({ db_host: db, db_password: "longenough", web_port: "8082" });
  });
  it("points the load balancer at every web server", () => {
    const urls = four.filter((p) => p.app === "wordpress").map((p) => `${p.node.ip_address}:8082`).join(",");
    expect(settingsFor(by("loadbalancer"), four, s)).toEqual({ backends: urls, web_port: "8085" });
  });
});

describe("siteUrl and buildProblems", () => {
  const status = (p: { app: string }) => ({ endpoints: [{ name: "web", port: p.app === "loadbalancer" ? 8085 : 8082, protocol: "tcp" }] } as AppStatus);
  it("gives the load balancer's address", () => expect(siteUrl(four, status)).toBe(`http://${four[0].node.ip_address}:8085/`));
  it("has no address until the port is known", () => expect(siteUrl(four, () => undefined)).toBeUndefined());
  it("accepts good settings and rejects bad ones", () => {
    expect(buildProblems(s)).toEqual([]);
    expect(buildProblems({ ...s, database: "Bad", lbPort: "0", webPort: "0" }).length).toBeGreaterThanOrEqual(3);
  });
});

describe("a node that has not answered", () => {
  it("is waited for, never taken to mean the part is not deployed", () => {
    // What a page that merely hasn't heard back yet sees: every status still loading.
    const unheard: Phases = Object.fromEntries(four.map((p) => [p.key, "unknown" as const]));
    const st = nextStep(four, unheard);
    expect(st.kind).toBe("wait");
    expect((st as { why: string }).why).toMatch(/Waiting to hear from n\d/);
  });
  it("holds back everything while any node is still unheard, even if the database is known to be missing", () => {
    const ph: Phases = { "mariadb-1": "not_deployed", "wordpress-1": "unknown", "wordpress-2": "not_deployed", "loadbalancer-1": "not_deployed" };
    expect(nextStep(four, ph).kind).toBe("wait");
  });
  it("is deployed only once the nodes say it is not there", () => {
    const ph: Phases = Object.fromEntries(four.map((p) => [p.key, "not_deployed" as const]));
    expect(nextStep(four, ph)).toMatchObject({ kind: "deploy" });
  });
});

describe("primary and replica", () => {
  const five = partsFrom(planOnNodes(layoutComponents(project, layout("five")), nodes).placed).parts;
  const dbs = five.filter((p) => p.app === "mariadb");
  it("starts the replica only after the primary runs, and the web servers use the primary", () => {
    expect((nextStep(five, {}) as { parts: { key: string }[] }).parts.map((p) => p.key)).toEqual([dbs[0].key]);
    const st = nextStep(five, { [dbs[0].key]: "running" }) as { parts: { key: string }[] };
    expect(st.parts.map((p) => p.key)).toEqual(expect.arrayContaining([dbs[1].key, "wordpress-1", "wordpress-2"]));
  });
  it("waits for the replica too before it calls the build done", () => {
    const ph: Phases = Object.fromEntries(five.filter((p) => p.key !== dbs[1].key).map((p) => [p.key, "running" as const]));
    ph[dbs[1].key] = "deploying";
    expect(nextStep(five, ph).kind).toBe("wait");
  });
  it("gives the replica the primary's address and the shared replication password", () => {
    expect(settingsFor(dbs[0], five, s)).toMatchObject({ replication: "primary", repl_password: "replpass12", database: "app" });
    expect(settingsFor(dbs[1], five, s)).toEqual({ password: "longenough", replication: "replica", primary_host: dbs[0].node.ip_address, repl_password: "replpass12" });
    expect(settingsFor(five.find((p) => p.key === "wordpress-1")!, five, s).db_host).toBe(dbs[0].node.ip_address);
  });
});

describe("monitoring on nodes", () => {
  const mon = PROJECTS.find((p) => p.id === "monitoring")!;
  const two = mon.layouts!.find((l) => l.id === "two")!;
  const one = mon.layouts!.find((l) => l.id === "one")!;
  const placedTwo = planOnNodes(layoutComponents(mon, two), nodes).placed;
  const built = monitoringParts(placedTwo, nodes);
  const exporters = built.parts.filter((p) => p.app === "nodeexporter");
  const prom = built.parts.find((p) => p.app === "prometheus")!;
  const graf = built.parts.find((p) => p.app === "grafana")!;
  const ms: BuildSettings = { ...s, exporterPort: "19100", promPort: "9090", grafanaPort: "3000", dashboard: '{"uid":"x"}' };

  it("puts an exporter on every node, Prometheus on the metrics node and Grafana on the dashboards node", () => {
    expect(exporters).toHaveLength(nodes.length);
    expect(prom.node.id).not.toBe(graf.node.id);
  });
  it("leaves out nodes the user unticked, and Prometheus only scrapes the rest", () => {
    const skipped = monitoringParts(placedTwo, nodes, new Set([nodes[0].id]));
    const ex = skipped.parts.filter((p) => p.app === "nodeexporter");
    expect(ex).toHaveLength(nodes.length - 1);
    expect(ex.some((p) => p.node.id === nodes[0].id)).toBe(false);
    const promPart = skipped.parts.find((p) => p.app === "prometheus")!;
    expect(settingsFor(promPart, skipped.parts, ms).targets).not.toContain(nodes[0].ip_address + ":");
  });
  it("names each node a build touches once", () => {
    const names = nodesTouched(built.parts).map((n) => n.id);
    expect(new Set(names).size).toBe(names.length);
  });
  it("runs both on one node for the combined layout", () => {
    const b = monitoringParts(planOnNodes(layoutComponents(mon, one), nodes).placed, nodes);
    expect(b.parts.find((p) => p.app === "prometheus")!.node.id).toBe(b.parts.find((p) => p.app === "grafana")!.node.id);
  });
  it("starts exporters first, then Prometheus once they all run, then Grafana", () => {
    const keys = (st: unknown) => (st as { parts: { key: string }[] }).parts.map((p) => p.key);
    expect(keys(nextStep(built.parts, {}))).toEqual(exporters.map((e) => e.key));
    const ph: Phases = Object.fromEntries(exporters.map((e) => [e.key, "running" as const]));
    expect(keys(nextStep(built.parts, ph))).toEqual([prom.key]);
    expect(keys(nextStep(built.parts, { ...ph, [prom.key]: "running" }))).toEqual([graf.key]);
    expect(nextStep(built.parts, Object.fromEntries(built.parts.map((p) => [p.key, "running" as const]))).kind).toBe("done");
  });
  it("points Prometheus at every exporter and Grafana at Prometheus", () => {
    expect(settingsFor(prom, built.parts, ms).targets.split(",")).toHaveLength(nodes.length);
    expect(settingsFor(prom, built.parts, ms).targets).toContain(`${exporters[0].node.ip_address}:19100`);
    expect(settingsFor(graf, built.parts, ms)).toMatchObject({ prometheus_url: `http://${prom.node.ip_address}:9090`, password: "longenough", web_port: "3000", dashboard: '{"uid":"x"}' });
  });
  it("links to Grafana and checks its settings", () => {
    const status = () => ({ endpoints: [{ name: "web", port: 3000, protocol: "tcp" }] } as AppStatus);
    expect(siteUrl(built.parts, status)).toBe(`http://${graf.node.ip_address}:3000/`);
    expect(monitoringBuildProblems(ms)).toEqual([]);
    expect(monitoringBuildProblems({ ...ms, grafanaPort: "0", password: "short" })).toHaveLength(2);
  });
});

describe("who can reach the monitoring apps", () => {
  const mon = PROJECTS.find((p) => p.id === "monitoring")!;
  const two = mon.layouts!.find((l) => l.id === "two")!;
  const built = monitoringParts(planOnNodes(layoutComponents(mon, two), nodes).placed, nodes);
  const base: BuildSettings = { database: "app", user: "app", password: "grafpass12", replPassword: "x", webPort: "8082", lbPort: "8085", exporterPort: "19100", promPort: "9090", grafanaPort: "3000" };

  it("by default asks each app to listen on its node's registered address, the one Prometheus scrapes", () => {
    for (const part of built.parts) {
      expect(settingsFor(part, built.parts, base)).toMatchObject({ bind_address: part.node.ip_address });
      expect(settingsFor(part, built.parts, { ...base, reach: "auto" })).toMatchObject({ bind_address: part.node.ip_address });
    }
    const exporter = built.parts.find((p) => p.app === "nodeexporter")!;
    const prom = built.parts.find((p) => p.app === "prometheus")!;
    expect(settingsFor(prom, built.parts, base).targets).toContain(`${exporter.node.ip_address}:19100`);
  });

  it("does not pass on an address that is not an IP", () => {
    const odd = { ...built.parts[0], node: { ...built.parts[0].node, ip_address: "pi-04.lan" } };
    expect(settingsFor(odd, built.parts, base)).not.toHaveProperty("bind_address");
  });

  it("asks for every interface only when chosen, and only for the monitoring apps", () => {
    for (const part of built.parts) expect(settingsFor(part, built.parts, { ...base, reach: "all" })).toMatchObject({ bind_address: "all" });
  });

  it("drops bind_address and tries again when an older agent refuses it by name", () => {
    const settings = { web_port: "9090", bind_address: "10.0.0.5" };
    expect(withoutBindAddress(settings, new Error('unknown setting "bind_address" for prometheus'))).toEqual({ web_port: "9090" });
    expect(withoutBindAddress(settings, new Error("port 9090 is in use"))).toBeNull();
    expect(withoutBindAddress({ web_port: "9090" }, new Error('unknown setting "bind_address" for prometheus'))).toBeNull();
  });
});

import { isExistingData, withDataChoice } from "./nodeBuild";
import { ApiError } from "@/api/client";
describe("data left from an earlier build", () => {
  it("is recognised by the controller's code, not by its wording", () => {
    expect(isExistingData(new ApiError(409, "anything", "existing_data"))).toBe(true);
    expect(isExistingData(new ApiError(409, "existing data: x"))).toBe(false);
    expect(isExistingData(new Error("x"))).toBe(false);
    expect(isExistingData(null)).toBe(false);
  });
  it("adds the choice to a refused part's settings only", () => {
    expect(withDataChoice({ password: "p" }, null)).toEqual({ password: "p" });
    expect(withDataChoice({ password: "p" }, "move_aside")).toEqual({ password: "p", existing_data: "move_aside" });
  });
});

describe("a build with no load balancer", () => {
  const s = { database: "app", user: "app", password: "x", replPassword: "y", webPort: "8082", lbPort: "oops" } as never;
  it("does not check a front door port it will not use", () => {
    expect(buildProblems(s, false)).toEqual([]);
    expect(buildProblems(s, true).join(" ")).toMatch(/front door/);
  });
  it("shares the address of the first web server", () => {
    const parts = partsFrom([
      { component: { role: "database" }, node: nodes[0] },
      { component: { role: "web server" }, node: nodes[1] },
    ]).parts;
    expect(siteUrl(parts, (p) => (p.app === "wordpress" ? ({ endpoints: [{ name: "web", port: 8082 }] } as never) : undefined))).toBe(`http://${nodes[1].ip_address}:8082/`);
  });
});

describe("the database comes first when there is no load balancer either", () => {
  const parts = partsFrom([
    { component: { role: "database" }, node: nodes[0] },
    { component: { role: "web server" }, node: nodes[1] },
  ]).parts;
  it("starts the database, waits for it, then starts the web server", () => {
    expect(nextStep(parts, { "mariadb-1": "not_deployed", "wordpress-1": "not_deployed" })).toMatchObject({ kind: "deploy", parts: [{ app: "mariadb" }] });
    expect(nextStep(parts, { "mariadb-1": "deploying", "wordpress-1": "not_deployed" })).toMatchObject({ kind: "wait" });
    expect(nextStep(parts, { "mariadb-1": "running", "wordpress-1": "not_deployed" })).toMatchObject({ kind: "deploy", parts: [{ app: "wordpress" }] });
    expect(nextStep(parts, { "mariadb-1": "running", "wordpress-1": "running" })).toMatchObject({ kind: "done" });
  });
});

describe("removing in dependency order", () => {
  const n = (id: number) => ({ id, name: `n${id}`, ip_address: `10.0.0.${id}` }) as PiNode;
  const part = (app: PartApp, id: number): NodePart => ({ key: `${app}-${id}`, app, label: app, node: n(id) });
  it("removes the load balancer, then the web servers, then the database, even when the database node comes first", () => {
    const order = removalOrder([part("mariadb", 1), part("wordpress", 2), part("loadbalancer", 3)]);
    expect(order.map((p) => p.app)).toEqual(["loadbalancer", "wordpress", "mariadb"]);
  });
  it("removes the web server before the database when the web server is on the lower node id", () => {
    const order = removalOrder([part("wordpress", 1), part("mariadb", 2)]);
    expect(order.map((p) => p.app)).toEqual(["wordpress", "mariadb"]);
    expect(removalOrder([part("mariadb", 1), part("wordpress", 2)]).map((p) => p.app)).toEqual(["wordpress", "mariadb"]);
  });
  it("keeps the node order among parts of one kind", () => {
    expect(removalOrder([part("wordpress", 5), part("wordpress", 2)]).map((p) => p.node.id)).toEqual([5, 2]);
  });
});

describe("a web server added to a database that is already there", () => {
  it("points at the database's address with the typed password", () => {
    const db = { key: "mariadb-1", app: "mariadb", label: "database", node: { id: 1, name: "n1", ip_address: "10.0.0.1" } } as NodePart;
    expect(webOnlySettings(db, { database: "app", user: "app", webPort: "8082" }, "typedpass1")).toEqual({ db_host: "10.0.0.1", db_name: "app", db_user: "app", db_password: "typedpass1", web_port: "8082" });
  });
});

describe("WordPress setup on deploy", () => {
  const withAdmin: BuildSettings = { ...s, adminPassword: "AdminPass123" };
  it("hands the first web server an administrator password and tells the others to leave the setup alone", () => {
    expect(settingsFor(four.find((p) => p.key === "wordpress-1")!, four, withAdmin)).toMatchObject({ admin_password: "AdminPass123", admin_user: "admin" });
    const second = settingsFor(four.find((p) => p.key === "wordpress-2")!, four, withAdmin);
    expect(second).toMatchObject({ site_setup: "skip" });
    expect(second).not.toHaveProperty("admin_password");
  });
  it("sends no setup settings when no password was made, as before", () => {
    const first = settingsFor(four.find((p) => p.key === "wordpress-1")!, four, s);
    expect(first).not.toHaveProperty("admin_password");
    expect(first).not.toHaveProperty("site_setup");
  });
  it("drops only the setup settings for an agent that does not know them", () => {
    const given = { db_host: "10.0.0.4", admin_password: "x", admin_user: "admin", site_setup: "skip", web_port: "8082" };
    expect(withoutSetupSettings(given, new Error('unknown setting "admin_password" for wordpress'))).toEqual({ db_host: "10.0.0.4", web_port: "8082" });
    expect(withoutSetupSettings(given, new Error("port is already allocated"))).toBeNull();
  });
});
