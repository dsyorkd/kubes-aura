import type { AppStatus } from "@/api/types";
import { isPresent, phaseLabel } from "./pihole";
import { portProblem } from "./ports";

export { isPresent, phaseLabel };

export interface GitForm {
  nodeId: number;
  webPort: string;
  sshPort: string;
  adminUser: string;
  adminEmail: string;
  /** Empty means the node's own address and the web port. */
  siteUrl: string;
  /** Switch the Git server's CI on, so a build runner can sign in to it. Off unless asked for. */
  actions: boolean;
}

export const GIT_DEFAULTS = { webPort: "3030", sshPort: "2222", adminUser: "owner", adminEmail: "owner@example.com" };

/** Names Gitea keeps for its own pages. */
const RESERVED_USERS = ["admin", "api", "assets", "attachments", "avatars", "explore", "issues", "login", "metrics", "notifications", "org", "pulls", "repo", "robots", "user", "devtest"];

/** The problems with the form, in plain words; empty when it can go ahead. */
export function formProblems(f: GitForm): string[] {
  const out: string[] = [];
  if (!f.nodeId) out.push("Pick the node that will hold the repositories.");
  for (const [port, what, own] of [[f.webPort, "The web port", GIT_DEFAULTS.webPort], [f.sshPort, "The Git SSH port", GIT_DEFAULTS.sshPort]] as const) {
    const n = Number(port);
    // Only the node's own SSH port is a hard refusal here: the node itself says if a port is taken.
    if (n === 22) out.push(`${what} cannot be 22: that is the node's own SSH port. Use ${GIT_DEFAULTS.sshPort}.`);
    else if (!Number.isInteger(n) || n < 1024 || n > 65535) out.push(`${what} should be a number from 1024 to 65535.`);
    else if (port !== own) {
      const problem = portProblem(n, what);
      if (problem) out.push(problem);
    }
  }
  if (f.webPort === f.sshPort) out.push("The web port and the SSH port should be different.");
  if (!/^[a-z][a-z0-9_-]{2,30}$/.test(f.adminUser)) out.push("The user name should be 3 to 31 lowercase letters, digits, - and _, starting with a letter.");
  else if (RESERVED_USERS.includes(f.adminUser)) out.push(`"${f.adminUser}" is a name the Git server keeps for itself: pick another (owner works).`);
  if (!/^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,200}\.[A-Za-z]{2,24}$/.test(f.adminEmail)) out.push("The email address should look like name@example.com.");
  if (f.siteUrl !== "" && !siteUrlOk(f.siteUrl)) out.push("The site address should look like http://git.lan:3030/, with no account, path or query.");
  return out;
}

function siteUrlOk(v: string): boolean {
  try {
    const u = new URL(v);
    return (u.protocol === "http:" || u.protocol === "https:") && u.hostname !== "" && u.username === "" && u.password === "" && (u.pathname === "/" || u.pathname === "") && u.search === "" && u.hash === "";
  } catch {
    return false;
  }
}

/** Settings for the controller. The page makes the password, so it is always sent. */
export function settingsOf(f: GitForm, password: string, dataChoice?: "reuse" | "move_aside"): Record<string, string> {
  const s: Record<string, string> = { web_port: f.webPort, ssh_port: f.sshPort, admin_user: f.adminUser, admin_email: f.adminEmail, admin_password: password };
  if (f.siteUrl) s.site_url = f.siteUrl;
  if (f.actions) s.actions = "true";
  if (dataChoice) s.existing_data = dataChoice;
  return s;
}

const port = (s: AppStatus | undefined, name: string) => s?.endpoints.find((e) => e.name === name)?.port;

/** The address of the web page, or undefined until the app reports its web port. */
export const webUrl = (ip: string, s?: AppStatus) => (port(s, "web") ? `http://${ip}:${port(s, "web")}/` : undefined);

/** How to clone over SSH, or undefined until the app reports both ports. */
export const sshClone = (ip: string, user: string, repo: string, s?: AppStatus) => {
  const p = port(s, "ssh");
  return p ? `ssh://git@${ip}:${p}/${user}/${repo}.git` : undefined;
};

/** What a person can do about a failed deploy, from the agent's message. */
export function failureHint(message?: string): string {
  const m = (message ?? "").toLowerCase();
  if (m.includes("port is already allocated") || m.includes("address already in use")) return "Something on that node already uses the web port or the Git SSH port. Pick other ports, or stop what is using them, then try again.";
  if (m.includes("administrator") || m.includes("first-time setup")) return "The server started but its first account was not made. Open the web page and check; removing it keeping the repositories and starting again sets the password afresh.";
  if (m.includes("docker")) return "Installing or starting Docker failed on that node. Check it has internet access and enough free space, then try again.";
  return "Try again, and check the node's internet access and free disk space.";
}

/** The agent says this when the server runs but its first account was not finished: no password made here can be trusted. */
export function setupUnfinished(message: string | undefined): boolean {
  return !!message && message.includes("first-time setup was not finished");
}
