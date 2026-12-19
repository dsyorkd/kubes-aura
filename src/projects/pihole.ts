import type { AppPhase, AppStatus } from "@/api/types";

export interface PiholeForm {
  nodeId: number;
  timezone: string;
  webPort: string;
  password: string;
}

/** The problems with a deploy form, in plain words; empty when it can go ahead. */
export function formProblems(f: PiholeForm): string[] {
  const out: string[] = [];
  if (!f.nodeId) out.push("Pick the node that will be your DNS server.");
  if (f.password !== "" && !/^[\x21-\x7e]{8,128}$/.test(f.password)) out.push("A password needs 8 or more characters and no spaces, or leave it blank to get one made for you.");
  if (!/^[A-Za-z0-9_+\-/]{1,64}$/.test(f.timezone)) out.push("The timezone should look like Europe/London or America/Chicago.");
  const port = Number(f.webPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535 || port === 53) out.push("The web port should be a number from 1 to 65535, and not 53 (that is DNS).");
  return out;
}

/** Settings for the controller. Blank fields are left out so the controller picks its defaults. */
export function settingsOf(f: PiholeForm): Record<string, string> {
  const s: Record<string, string> = { timezone: f.timezone, web_port: f.webPort };
  if (f.password) s.password = f.password;
  return s;
}

/** The address of Pi-hole's admin page, or undefined until the app reports its web port. */
export function adminUrl(ip: string, status?: AppStatus): string | undefined {
  const web = status?.endpoints.find((e) => e.name === "web");
  return web && web.port > 0 ? `http://${ip}${web.port === 80 ? "" : `:${web.port}`}/admin` : undefined;
}

const LABELS: Record<AppPhase, string> = {
  not_deployed: "Not installed",
  deploying: "Installing",
  running: "Running",
  stopped: "Stopped",
  removing: "Removing",
  failed: "Failed",
  unspecified: "Unknown",
};
export const phaseLabel = (p: AppPhase) => LABELS[p] ?? LABELS.unspecified;

/** A phase that means the app is on the node, in some state. */
export const isPresent = (p?: AppPhase) => p !== undefined && p !== "not_deployed" && p !== "unspecified";

/** What a person can do about a failed deploy, from the agent's message. */
export function failureHint(message?: string): string {
  const m = (message ?? "").toLowerCase();
  if (m.includes("port is already allocated") || m.includes("address already in use")) {
    return "Something else on that node is already using port 53 or the web port. On many systems that is the built-in DNS stub; stop it, or pick another web port, then try again.";
  }
  if (m.includes("docker")) return "Installing or starting Docker failed on that node. Check it has internet access and enough free space, then try again.";
  return "Try again, and check the node's internet access and free disk space.";
}
