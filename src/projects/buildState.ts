import { clearOnSignOut } from "@/lib/sessionSecrets";
import type { BuildSettings, DataChoice, NodePart } from "./nodeBuild";

export interface Build {
  /** What this tab is in the middle of building. */
  pending: { parts: NodePart[]; settings: BuildSettings } | null;
  /** The generated database password, shown once; kept in memory only, never in storage. */
  shownPassword: string | null;
  /** The generated WordPress administrator password, shown once; memory only. */
  shownAdminPassword: string | null;
  /** True when WordPress's setup was handed to the node, false when the person must finish it (or an agent was too old). */
  setupDone: boolean;
  /** Parts whose node still has data from an earlier build and refused to deploy over it until a choice is made. */
  refused: Set<string>;
  /** What the person chose to do with that data. */
  dataChoice: DataChoice | null;
}

/**
 * One build per project, so opening another project mid-build never picks up, continues or shows another one's
 * parts or password. Cleared at sign-out.
 */
const builds = new Map<string, Build>();

export function buildOf(projectId: string): Build {
  let b = builds.get(projectId);
  if (!b) {
    b = { pending: null, shownPassword: null, shownAdminPassword: null, setupDone: false, refused: new Set(), dataChoice: null };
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
  b.refused = new Set();
  b.dataChoice = null;
}
