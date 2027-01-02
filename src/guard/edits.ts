// Finds unsaved edits in a part of the page without each form having to report them.
//
// A field counts as edited when the person typed in it, it still holds what they typed, and that differs from what it held
// before they started. So a form that empties itself after Apply, a field the page refills from the controller, and a
// field put back the way it was all count as saved. Filters and searches are not edits: mark them with data-unguarded.
type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
interface Track { before: string; last: string }

const valueOf = (c: Control) => (c instanceof HTMLInputElement && (c.type === "checkbox" || c.type === "radio") ? String(c.checked) : c.value);
const isControl = (t: EventTarget | null): t is Control =>
  t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement;
const ignored = (c: Control) => c.closest("[data-unguarded]") !== null || (c instanceof HTMLInputElement && ["button", "submit", "reset", "hidden", "file"].includes(c.type));

export class EditTracker {
  private tracks = new Map<Control, Track>();
  /** What a field held when it was first focused, so the value before the first keystroke is known. */
  private seen = new WeakMap<Control, string>();

  /** A field got focus: remember what it holds before any typing. */
  focus(target: EventTarget | null) {
    if (isControl(target) && !this.tracks.has(target) && !this.seen.has(target)) this.seen.set(target, valueOf(target));
  }

  /** The person changed a field. */
  edit(target: EventTarget | null) {
    if (!isControl(target) || ignored(target)) return;
    const now = valueOf(target);
    const t = this.tracks.get(target);
    if (t) { t.last = now; return; }
    // Focus is not always given first (a checkbox in Safari), so fall back to the field's own default.
    const before = this.seen.get(target) ?? (target instanceof HTMLInputElement && (target.type === "checkbox" || target.type === "radio") ? String(target.defaultChecked) : "defaultValue" in target ? target.defaultValue : "");
    this.tracks.set(target, { before, last: now });
  }

  /** True when a field still holds what the person typed and it differs from what it held before. */
  dirty(): boolean {
    for (const [c, t] of [...this.tracks]) {
      if (!c.isConnected) { this.tracks.delete(c); continue; }
      const now = valueOf(c);
      if (now === t.last && now !== t.before) return true;
    }
    return false;
  }

  /** What was typed has been sent: stop asking about it. */
  clear() {
    this.tracks.clear();
    this.seen = new WeakMap();
  }
}
