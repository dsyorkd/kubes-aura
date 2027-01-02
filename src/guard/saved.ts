// A small signal that a change was saved. The API client calls noteSaved() after every write the controller accepted, and
// the unsaved-edit tracker reads it as "what was typed has been sent", so it stops asking about those fields.
const listeners = new Set<() => void>();

/** Called by the API client after a POST, PUT or DELETE the controller accepted. */
export function noteSaved() {
  for (const fn of [...listeners]) fn();
}

/** Calls fn after each accepted write. Returns a function that stops listening. */
export function onSaved(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
