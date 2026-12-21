import { describe, expect, it } from "vitest";
import type { AppStatus, PiNode } from "@/api/types";
import { PROJECTS, layoutComponents } from "./catalog";
import { buildProblems, nextStep, partsFrom, settingsFor, siteUrl, type BuildSettings, type Phases } from "./nodedeploy";
import { planOnNodes } from "./placement";

const GB = 1024 ** 3;
const node = (id: number) => ({ id, name: `n${id}`, ip_address: `10.0.0.${id}`, memory: 3.7 * GB, status: "ready" } as PiNode);
const project = PROJECTS.find((p) => p.id === "web-db-lb")!;
const layout = (id: string) => project.layouts!.find((l) => l.id === id)!;
const nodes = [1, 2, 3, 4, 5].map(node);
const four = partsFrom(planOnNodes(layoutComponents(project, layout("four")), nodes).placed).parts;
const s: BuildSettings = { database: "app", user: "app", password: "longenough", webPort: "8082", lbPort: "8085" };

describe("partsFrom", () => {
  it("names each part and keeps one node each", () => {
    expect(four.map((p) => [p.key, p.app])).toEqual([["loadbalancer-1", "loadbalancer"], ["wordpress-1", "wordpress"], ["wordpress-2", "wordpress"], ["mariadb-1", "mariadb"]]);
    expect(new Set(four.map((p) => p.node.id)).size).toBe(4);
  });
  it("refuses a replicated database", () => {
    const five = partsFrom(planOnNodes(layoutComponents(project, layout("five")), nodes).placed);
    expect(five.parts).toEqual([]);
    expect(five.problem).toMatch(/replicated database/);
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
