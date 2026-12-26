import type { CIRunnerStatus, PiNode } from "@/api/types";

export interface BuildForm {
  nodeId: number;
  gitUrl: string;
  token: string;
  name: string;
}

/** The Git server's address as the build node should reach it: its own address and web port, no trailing slash. */
export const defaultGitUrl = (webUrl: string | undefined) => (webUrl ?? "").replace(/\/+$/, "");

/** 32-bit ARM nodes have no build runner. An empty or unknown architecture is left to the node to answer. */
export function lacksRunnerBuild(arch: string | undefined): boolean {
  const a = (arch ?? "").toLowerCase();
  return a === "arm" || /^armv[5-7]/.test(a) || a === "armhf" || a === "i386" || a === "i686";
}

/** The problems with the form, in plain words; empty when it can go ahead. */
export function buildProblems(f: BuildForm): string[] {
  const out: string[] = [];
  if (!f.nodeId) out.push("Pick the node that will run the builds.");
  if (!/^https?:\/\/[^\s/@:]+(:\d{1,5})?$/.test(f.gitUrl)) out.push("The Git server address should look like http://192.168.1.20:3030, with no path and no account.");
  if (f.token.length < 8 || /[\s"'\\$`]/.test(f.token)) out.push("Paste the registration token from the Git server's runner page.");
  if (f.name !== "" && !/^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/.test(f.name)) out.push("The runner's name may hold letters, digits, dots, dashes and underscores.");
  return out;
}

/** True when the node's agent does not know build jobs yet. */
export const agentLacksRunner = (error: unknown) => error instanceof Error && /too old/i.test(error.message);

/** One line for a node in the picker. */
export const buildNodeLabel = (n: PiNode) => `${n.name} (${n.ip_address}${n.architecture ? `, ${n.architecture}` : ""})`;

/** What to tell a person whose node has jobs on but whose safety check fails. */
export const guardHint = (s: CIRunnerStatus) => (s.guard_error ? `Build jobs are stopped on this node: ${s.guard_error}` : undefined);

/** True when the Git server is reached over plain http, which sends the token and the runner's later traffic unencrypted. */
export const plainHttp = (gitUrl: string) => gitUrl.startsWith("http://");
