import type { AppPhase, AppStatus, PiNode } from "@/api/types";
import { isPresent } from "./pihole";

export type PartApp = "mariadb" | "wordpress" | "loadbalancer" | "nodeexporter" | "prometheus" | "grafana";

/** The apps each kind of project is made of. */
export type BuildKind = "web" | "monitoring";
export const APPS_OF: Record<BuildKind, PartApp[]> = {
  web: ["mariadb", "wordpress", "loadbalancer"],
  monitoring: ["nodeexporter", "prometheus", "grafana"],
};
export const kindOf = (projectId: string): BuildKind => (projectId === "monitoring" ? "monitoring" : "web");

const PART_LABEL: Record<PartApp, string> = { mariadb: "Database", wordpress: "Web server", loadbalancer: "Load balancer", nodeexporter: "Node exporter", prometheus: "Prometheus", grafana: "Grafana" };
export const labelOfApp = (a: PartApp) => PART_LABEL[a];

/** One app of the project on one node. */
export interface NodePart {
  /** Unique within the build, e.g. "wordpress-2". */
  key: string;
  app: PartApp;
  label: string;
  node: PiNode;
}

export const APP_FOR_ROLE: Record<string, PartApp | undefined> = {
  database: "mariadb",
  "web server": "wordpress",
  "load balancer": "loadbalancer",
};

/** Turns the chosen nodes into parts, or says why the layout cannot be built on nodes yet. */
export function partsFrom(placed: { component: { role: string }; node?: PiNode }[]): { parts: NodePart[]; problem?: string } {
  const counts: Record<string, number> = {};
  const parts: NodePart[] = [];
  for (const p of placed) {
    const app = APP_FOR_ROLE[p.component.role];
    if (!app || !p.node) return { parts: [], problem: `${p.component.role} can't be built onto a node yet.` };
    counts[app] = (counts[app] ?? 0) + 1;
    parts.push({ key: `${app}-${counts[app]}`, app, label: counts[app] > 1 || app === "wordpress" ? `${p.component.role} ${counts[app]}` : p.component.role, node: p.node });
  }
  if ((counts.mariadb ?? 0) < 1 || (counts.mariadb ?? 0) > 2) return { parts: [], problem: "Use one database, or two for a primary and a replica." };
  if (counts.mariadb === 2) {
    // The first database is the primary the web servers use; the second keeps a live copy of it.
    parts.filter((x) => x.app === "mariadb").forEach((x, i) => { x.label = i === 0 ? "database (primary)" : "database (replica)"; });
  }
  if ((counts.wordpress ?? 0) < 1) return { parts: [], problem: "This layout has no web server." };
  if ((counts.loadbalancer ?? 0) > 1) return { parts: [], problem: "Use one load balancer." };
  return { parts };
}

/**
 * What each part's node reports. "unknown" means the node has not answered yet (still loading, or unreachable):
 * that is never taken to mean "not deployed", or a page that merely hasn't heard back would deploy the part again.
 */
export type Phases = Record<string, AppPhase | "unknown" | undefined>;

export type Step =
  | { kind: "deploy"; parts: NodePart[] }
  | { kind: "wait"; why: string }
  | { kind: "failed"; part: NodePart }
  | { kind: "done" };

const running = (ph: Phases, p: NodePart) => ph[p.key] === "running";

/** The parts that must be running before this one can start, because it needs their addresses. */
function needs(p: NodePart, parts: NodePart[]): NodePart[] {
  const of = (app: PartApp) => parts.filter((x) => x.app === app);
  switch (p.app) {
    case "mariadb": return p.key === of("mariadb")[0]?.key ? [] : of("mariadb").slice(0, 1); // a replica copies the primary
    case "wordpress": return of("mariadb").slice(0, 1);
    case "loadbalancer": return of("wordpress");
    case "prometheus": return of("nodeexporter");
    case "grafana": return of("prometheus");
    default: return [];
  }
}

/**
 * What to do next, decided only from what each node reports. A part starts once the parts it needs run, because it
 * needs their addresses: the database before the web servers and the replica, the web servers before the load
 * balancer, the node exporters before Prometheus, and Prometheus before Grafana.
 */
export function nextStep(parts: NodePart[], ph: Phases): Step {
  const failed = parts.find((p) => ph[p.key] === "failed");
  if (failed) return { kind: "failed", part: failed };

  const unheard = parts.find((p) => ph[p.key] === "unknown");
  if (unheard) return { kind: "wait", why: `Waiting to hear from ${unheard.node.name} before deciding what to start.` };

  const todo = parts.filter((p) => !isPresent(ph[p.key] as AppPhase | undefined) && needs(p, parts).every((n) => running(ph, n)));
  if (todo.length > 0) return { kind: "deploy", parts: todo };

  if (parts.every((p) => running(ph, p))) return { kind: "done" };
  const next = parts.find((p) => !running(ph, p));
  return { kind: "wait", why: `${next?.label ?? "A part"} on ${next?.node.name} is ${ph[next!.key] === "deploying" ? "installing" : "not running yet"}.` };
}

export interface BuildSettings {
  database: string;
  user: string;
  password: string;
  /** Used between a primary and its replica. */
  replPassword: string;
  webPort: string;
  lbPort: string;
  /** Monitoring ports. */
  exporterPort?: string;
  promPort?: string;
  grafanaPort?: string;
  /**
   * Who can reach the monitoring apps. "auto" (or left out) asks each app to
   * listen on its node's registered address, the same one the other monitoring
   * parts use to reach it; "all" listens on every network interface, as these
   * apps did before.
   */
    reach?: "auto" | "all";
  /** Grafana dashboard as JSON text. */
  dashboard?: string;
  /**
   * Password for WordPress's administrator. With it the node finishes the site's setup itself, so the setup page is
   * never open to whoever finds it first. Only the first web server gets it; the others share its database.
   */
  adminPassword?: string;
  /**
   * The most memory each container this build starts may use, such as "512m" or "2g", or "none" for no cap. Left empty,
   * the node picks a share of its own memory. It is passed to the agent as the memory_limit setting.
   */
  memoryLimit?: string;
}

/** Nodes whose agent predates memory limits, so the limit the person typed was left out of their deploy. */
export const limitDropped = new Set<string>();

/** What the agent accepts for memory_limit: a whole number of megabytes or gigabytes, or "none". */
const MEMORY_LIMIT = /^([1-9][0-9]{0,6}[mg]|none)$/;

/** Why a memory limit would be refused, or null when it is fine (empty means "let the node decide"). */
export function memoryLimitProblem(v: string | undefined): string | null {
  const value = (v ?? "").trim();
  if (value === "" || MEMORY_LIMIT.test(value)) return null;
  return 'The memory limit should be a number followed by m or g, such as 512m or 2g, or "none" for no limit.';
}

/** The settings the agent needs to deploy one part. */
export function settingsFor(part: NodePart, all: NodePart[], s: BuildSettings): Record<string, string> {
  const out = baseSettingsFor(part, all, s);
  const limit = (s.memoryLimit ?? "").trim();
  if (limit !== "" && !memoryLimitProblem(limit)) out.memory_limit = limit;
  if (part.app === "nodeexporter" || part.app === "prometheus" || part.app === "grafana") {
    if (s.reach === "all") out.bind_address = "all";
    else if (isIpAddress(part.node.ip_address)) out.bind_address = part.node.ip_address;
  }
  return out;
}

/** A node's registered address is only passed on when it really is an IP address. */
function isIpAddress(v: string | undefined): v is string {
  return !!v && (/^(\d{1,3}\.){3}\d{1,3}$/.test(v) || (v.includes(":") && /^[0-9a-fA-F:.]+$/.test(v)));
}

/**
 * An agent that is older than the bind_address setting refuses it by name. The
 * request is then sent again without it, so the app still deploys (and listens
 * as that agent always did). Returns null when the error is about something else.
 */
export function withoutBindAddress(settings: Record<string, string>, error: unknown): Record<string, string> | null {
  const text = error instanceof Error ? error.message : String(error ?? "");
  if (!("bind_address" in settings) || !/unknown setting.*bind_address/i.test(text)) return null;
  const rest = { ...settings };
  delete rest.bind_address;
  return rest;
}

/**
 * For an agent from before app memory limits: the same settings without memory_limit, or null when the error is
 * about something else. The app then deploys as that agent always did, with no cap.
 */
export function withoutMemoryLimit(settings: Record<string, string>, error: unknown): Record<string, string> | null {
  const text = error instanceof Error ? error.message : String(error ?? "");
  if (!("memory_limit" in settings) || !/unknown setting.*memory_limit/i.test(text)) return null;
  const rest = { ...settings };
  delete rest.memory_limit;
  return rest;
}

/**
 * For an agent from before WordPress setup was finished on deploy: the same settings without the setup ones, or null
 * when the error is about something else. The site is then open until its owner finishes the setup page.
 */
export function withoutSetupSettings(settings: Record<string, string>, error: unknown): Record<string, string> | null {
  const text = error instanceof Error ? error.message : String(error ?? "");
  if (!/unknown setting.*(admin_password|admin_user|site_setup)/i.test(text)) return null;
  const rest = { ...settings };
  delete rest.admin_password; delete rest.admin_user; delete rest.site_setup;
  return rest;
}

/** The settings an older agent does not know, in the order they are tried. */
export type Unsupported = "setup" | "memory" | "bind";

/**
 * For an agent that refused a setting it does not know: the same settings without that one feature, and which it was.
 * Only one feature is removed per call, so an agent that is older in several ways is retried until it accepts the
 * request. Returns null when the error is about something else.
 */
export function withoutUnsupported(settings: Record<string, string>, error: unknown): { settings: Record<string, string>; dropped: Unsupported } | null {
  const noSetup = withoutSetupSettings(settings, error);
  if (noSetup) return { settings: noSetup, dropped: "setup" };
  const uncapped = withoutMemoryLimit(settings, error);
  if (uncapped) return { settings: uncapped, dropped: "memory" };
  const older = withoutBindAddress(settings, error);
  return older ? { settings: older, dropped: "bind" } : null;
}

function baseSettingsFor(part: NodePart, all: NodePart[], s: BuildSettings): Record<string, string> {
  if (part.app === "mariadb") {
    const dbs = all.filter((p) => p.app === "mariadb");
    if (dbs.length < 2) return { database: s.database, user: s.user, password: s.password };
    if (part.key === dbs[0].key) return { database: s.database, user: s.user, password: s.password, replication: "primary", repl_password: s.replPassword };
    return { password: s.password, replication: "replica", primary_host: dbs[0].node.ip_address, repl_password: s.replPassword };
  }
  if (part.app === "wordpress") {
    const db = all.find((p) => p.app === "mariadb"); // the primary, when there are two
    const out: Record<string, string> = { db_host: db?.node.ip_address ?? "", db_name: s.database, db_user: s.user, db_password: s.password, web_port: s.webPort };
    if (s.adminPassword) {
      const first = all.find((p) => p.app === "wordpress");
      if (first?.key === part.key) { out.admin_password = s.adminPassword; out.admin_user = "admin"; } else out.site_setup = "skip";
    }
    return out;
  }
  if (part.app === "nodeexporter") return { web_port: s.exporterPort ?? "19100" };
  if (part.app === "prometheus") {
    const targets = all.filter((p) => p.app === "nodeexporter").map((p) => `${p.node.ip_address}:${s.exporterPort ?? "19100"}`).join(",");
    return { targets, web_port: s.promPort ?? "9090" };
  }
  if (part.app === "grafana") {
    const prom = all.find((p) => p.app === "prometheus");
    const out: Record<string, string> = { prometheus_url: `http://${prom?.node.ip_address}:${s.promPort ?? "9090"}`, password: s.password, web_port: s.grafanaPort ?? "3000" };
    if (s.dashboard) out.dashboard = s.dashboard;
    return out;
  }
  const backends = all.filter((p) => p.app === "wordpress").map((w) => `${w.node.ip_address}:${s.webPort}`).join(",");
  return { backends, web_port: s.lbPort };
}

/** The address visitors should use: the load balancer when there is one, otherwise the first web server. */
export function siteUrl(parts: NodePart[], status: (p: NodePart) => AppStatus | undefined): string | undefined {
  const front = parts.find((p) => p.app === "loadbalancer") ?? parts.find((p) => p.app === "wordpress") ?? parts.find((p) => p.app === "grafana");
  const web = front && status(front)?.endpoints.find((e) => e.name === "web");
  return front && web && web.port > 0 ? `http://${front.node.ip_address}${web.port === 80 ? "" : `:${web.port}`}/` : undefined;
}

/** How far "in front" each part is: a part is removed before the parts it needs, so nothing is left pointing at a part that is gone. */
const FRONT: Record<PartApp, number> = { loadbalancer: 0, grafana: 0, wordpress: 1, prometheus: 1, mariadb: 2, nodeexporter: 2 };

/** The parts in the order to remove them: load balancer, then web servers, then the database, whatever order the nodes are listed in. */
export function removalOrder(parts: NodePart[]): NodePart[] {
  return parts.map((p, i) => ({ p, i })).sort((a, b) => FRONT[a.p.app] - FRONT[b.p.app] || a.i - b.i).map((x) => x.p);
}

/** Settings to start a web server on its own against a database that is already running. The password is typed in, never kept. */
export function webOnlySettings(db: NodePart, s: { database: string; user: string; webPort: string }, password: string): Record<string, string> {
  return { db_host: db.node.ip_address ?? "", db_name: s.database, db_user: s.user, db_password: password, web_port: s.webPort };
}

/** Problems with the settings, in plain words. */
export function buildProblems(s: BuildSettings, hasLoadBalancer = true): string[] {
  const out: string[] = [];
  if (!/^[a-z][a-z0-9_]{0,31}$/.test(s.database)) out.push("The database name should be lowercase letters, digits and underscores, starting with a letter.");
  if (!/^[a-z][a-z0-9_]{0,31}$/.test(s.user)) out.push("The database user should be lowercase letters, digits and underscores, starting with a letter.");
  for (const [what, v] of hasLoadBalancer ? ([["site", s.webPort], ["front door", s.lbPort]] as const) : ([["site", s.webPort]] as const)) {
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1 || n > 65535 || n === 53) out.push(`The ${what} port should be a number from 1 to 65535, and not 53.`);
  }
  if (hasLoadBalancer && s.webPort === s.lbPort) out.push("Use different ports for the web servers and the load balancer, in case you choose to put them on one node later.");
  const memory = memoryLimitProblem(s.memoryLimit);
  if (memory) out.push(memory);
  return out;
}

/**
 * The parts of the Home dashboard: a node exporter on every node that can run one, Prometheus on the metrics node and
 * Grafana on the dashboards node. With one combined node, both run there.
 */
export function monitoringParts(placed: { component: { role: string }; node?: PiNode }[], allNodes: PiNode[], skipIds: ReadonlySet<number> = new Set()): { parts: NodePart[]; problem?: string } {
  const metrics = placed.find((p) => p.component.role === "metrics store" || p.component.role === "dashboards and metrics")?.node;
  const dashboards = placed.find((p) => p.component.role === "dashboards" || p.component.role === "dashboards and metrics")?.node;
  if (!metrics || !dashboards) return { parts: [], problem: "Pick a node for the metrics and one for the dashboards." };
  const exporters = allNodes.filter((n) => !skipIds.has(n.id)).map((n) => ({ key: `nodeexporter-${n.id}`, app: "nodeexporter" as const, label: "node exporter", node: n }));
  return { parts: [...exporters, { key: "prometheus-1", app: "prometheus", label: "Prometheus", node: metrics }, { key: "grafana-1", app: "grafana", label: "Grafana", node: dashboards }] };
}

/** Problems with the monitoring settings, in plain words. */
export function monitoringBuildProblems(s: BuildSettings): string[] {
  const out: string[] = [];
  for (const [what, v] of [["node exporter", s.exporterPort], ["Prometheus", s.promPort], ["Grafana", s.grafanaPort]] as const) {
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1 || n > 65535 || n === 53) out.push(`The ${what} port should be a number from 1 to 65535, and not 53.`);
  }
  if (!/^[\x21-\x7e]{8,128}$/.test(s.password) && s.password !== "placeholder1") out.push("The Grafana password should be 8 to 128 printable characters without spaces.");
  const memory = memoryLimitProblem(s.memoryLimit);
  if (memory) out.push(memory);
  return out;
}

/** The distinct nodes a build touches, in order, so the review step can name every one of them. */
export function nodesTouched(parts: NodePart[]): PiNode[] {
  const seen = new Set<number>();
  return parts.filter((p) => !seen.has(p.node.id) && seen.add(p.node.id)).map((p) => p.node);
}

/** What to do with data an earlier build left on a node: use it as it is, or move it aside and start empty. */
export type DataChoice = "reuse" | "move_aside";

/** True when the controller says a node still has data from an earlier deploy and wants a choice. */
export function isExistingData(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "existing_data";
}

/**
 * Adds the choice to the settings of a part the node refused. It is sent only to parts that were refused, never to
 * all of them, because an agent from before the setting would reject the unknown name.
 */
export function withDataChoice(settings: Record<string, string>, choice: DataChoice | null): Record<string, string> {
  return choice ? { ...settings, existing_data: choice } : settings;
}
