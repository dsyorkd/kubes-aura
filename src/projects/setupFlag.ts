import { clearOnSignOut } from "@/lib/sessionSecrets";
import type { Build } from "./buildState";

/**
 * Whether a project's WordPress setup was handed to the node with a generated administrator password. It holds no
 * secret, so it can live in the tab's session storage and survive a reload; the password itself never does. Without
 * it a reloaded page could not tell a site that is waiting for its owner from one that was already set up.
 */
const KEY = (projectId: string) => `pi.wp-setup.${projectId}`;
const fallback = new Set<string>(); // where there is no session storage (tests, private modes that block it)

function store(): Storage | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
}

export function markSetupHanded(projectId: string): void {
  fallback.add(projectId);
  try { store()?.setItem(KEY(projectId), "1"); } catch { /* the in-memory copy still covers this page */ }
}

export function setupWasHanded(projectId: string): boolean {
  try {
    if (store()?.getItem(KEY(projectId)) === "1") return true;
  } catch { /* fall through */ }
  return fallback.has(projectId);
}

export function clearSetupHanded(projectId: string): void {
  fallback.delete(projectId);
  try { store()?.removeItem(KEY(projectId)); } catch { /* nothing more to do */ }
}

clearOnSignOut(() => {
  for (const id of [...fallback]) clearSetupHanded(id);
  try {
    const s = store();
    if (s) for (let i = s.length - 1; i >= 0; i--) { const k = s.key(i); if (k?.startsWith("pi.wp-setup.")) s.removeItem(k); }
  } catch { /* storage not available */ }
});

/** An agent that did not know the setup settings set nothing up: the password shown would belong to no administrator. */
export function dropAdminHandover(build: Pick<Build, "setupDone" | "shownAdminPassword">, projectId: string): void {
  build.setupDone = false;
  build.shownAdminPassword = null;
  clearSetupHanded(projectId);
}

/** Asks the browser to confirm before the page is left or reloaded; returns the function that stops asking. */
export function guardUnload(): () => void {
  const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
  window.addEventListener("beforeunload", warn);
  return () => window.removeEventListener("beforeunload", warn);
}
