import { clearOnSignOut } from "@/lib/sessionSecrets";
import type { BuildSettings, NodePart } from "./nodeBuild";

export interface Build {
  /** What this tab is in the middle of building. */
  pending: { parts: NodePart[]; settings: BuildSettings } | null;
  /** The generated database password, shown once; kept in memory only, never in storage. */
  shownPassword: string | null;
}

/**
 * One build per project, so opening another project mid-build never picks up, continues or shows another one's
 * parts or password. Cleared at sign-out.
 */
const builds = new Map<string, Build>();

export function buildOf(projectId: string): Build {
  let b = builds.get(projectId);
  if (!b) {
    b = { pending: null, shownPassword: null };
    builds.set(projectId, b);
  }
  return b;
}

clearOnSignOut(() => builds.clear());

/** Gives up waiting on a node: forgets the pending build and the shown password and removes nothing from any node. */
export function stopWaiting(projectId: string) {
  const b = buildOf(projectId);
  b.pending = null;
  b.shownPassword = null;
}
