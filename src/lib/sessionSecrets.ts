/**
 * Generated passwords (a database, Pi-hole, Grafana) are kept in memory for the tab until the user has copied
 * them, and never written to storage. They belong to whoever was signed in, so signing out clears them: the next
 * person to sign in on a shared browser without a reload must not see them.
 */
const clearers = new Set<() => void>();

/** Registers a function that forgets one page's generated passwords. Call it at module load. */
export function clearOnSignOut(fn: () => void): void {
  clearers.add(fn);
}

/** Forgets every generated password held in memory. Called when the user signs out or the session is lost. */
export function clearGeneratedSecrets(): void {
  clearers.forEach((fn) => fn());
}
