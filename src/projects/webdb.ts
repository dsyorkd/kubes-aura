import type { AppPhase, AppStatus } from "@/api/types";

export interface WebDbForm {
  dbNodeId: number;
  webNodeId: number;
  database: string;
  user: string;
  webPort: string;
}

const IDENT = /^[a-z][a-z0-9_]{0,31}$/;

/** The problems with the form, in plain words; empty when the build can start. */
export function formProblems(f: WebDbForm): string[] {
  const out: string[] = [];
  if (!f.dbNodeId) out.push("Pick the node that will hold the database.");
  if (!f.webNodeId) out.push("Pick the node that will serve the site.");
  if (f.dbNodeId && f.dbNodeId === f.webNodeId) out.push("Use two different nodes, so you can see them talk over the network.");
  if (!IDENT.test(f.database)) out.push("The database name should be lowercase letters, digits and underscores, starting with a letter.");
  if (!IDENT.test(f.user)) out.push("The database user should be lowercase letters, digits and underscores, starting with a letter.");
  const port = Number(f.webPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) out.push("The web port should be a number from 1 to 65535.");
  return out;
}

/** Settings for the database app. The controller makes up a password when none is given. */
export const dbSettings = (f: WebDbForm): Record<string, string> => ({ database: f.database, user: f.user });

/** Settings that point the web app at the database. */
export const webSettings = (f: WebDbForm, dbIp: string, password: string): Record<string, string> => ({
  db_host: dbIp, db_name: f.database, db_user: f.user, db_password: password, web_port: f.webPort,
});

/** What the orchestrator should do next, given how far each half has got. */
export type Next = "deploy-web" | "wait" | "idle";

/**
 * The web app needs a running database, so it starts only once the database reports running.
 * `planned` is true while the user has asked for the web app and it has not been started yet.
 */
export function nextStep(db: AppPhase | undefined, web: AppPhase | undefined, planned: boolean): Next {
  if (!planned) return "idle";
  if (web && web !== "not_deployed" && web !== "unspecified") return "idle";
  return db === "running" ? "deploy-web" : "wait";
}

/** The address of the site, or undefined until the web app reports its port. */
export function siteUrl(ip: string, status?: AppStatus): string | undefined {
  const web = status?.endpoints.find((e) => e.name === "web");
  return web && web.port > 0 ? `http://${ip}${web.port === 80 ? "" : `:${web.port}`}/` : undefined;
}

/** Plain words for the combined state, for a headline. */
export function summary(db?: AppPhase, web?: AppPhase): string {
  if (db === "failed" || web === "failed") return "Something went wrong";
  if (db === "running" && web === "running") return "Both are running";
  if (db === "deploying" || web === "deploying") return "Installing…";
  if (db === "running") return "The database is running";
  return "Not finished";
}
