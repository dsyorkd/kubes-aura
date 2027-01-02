import { useEffect, useState, useSyncExternalStore } from "react";
import { Button, inputClass } from "@/components/ui";

/** What a dialog asks: a yes or no, or a whole number as well. */
export interface DialogSpec {
  title: string;
  message: string;
  confirmLabel?: string;
  /** Styles the confirm button as a destructive action. */
  danger?: boolean;
  /** Asks for a whole number between min and max; the answer is that number. */
  number?: { label: string; initial: number; min: number; max: number };
}

interface Pending { spec: DialogSpec; done: (answer: number | boolean | null) => void }

// One dialog at a time; a second request waits its turn. A module-level store lets event handlers ask without
// threading state through every component, and the single <DialogHost /> in the layout shows it.
let current: Pending | null = null;
const queue: Pending[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function show(next: Pending | null) {
  current = next;
  emit();
}

function ask(spec: DialogSpec): Promise<number | boolean | null> {
  return new Promise((resolve) => {
    const p: Pending = {
      spec,
      done: (answer) => {
        resolve(answer);
        show(queue.shift() ?? null);
      },
    };
    if (current) queue.push(p);
    else show(p);
  });
}

/** Asks the person to confirm; resolves true only when they choose the confirm button. */
export async function confirmDialog(spec: Omit<DialogSpec, "number">): Promise<boolean> {
  return (await ask(spec)) === true;
}

/** Asks for a whole number; resolves null when they cancel. */
export async function numberDialog(spec: DialogSpec & { number: NonNullable<DialogSpec["number"]> }): Promise<number | null> {
  const answer = await ask(spec);
  return typeof answer === "number" ? answer : null;
}

/** A whole number within the range, or null for anything else (empty, fractions, out of range). */
export function parseCount(text: string, min: number, max: number): number | null {
  if (text.trim() === "") return null;
  const n = Number(text);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

/** Shows whatever dialog is waiting. Mount it once, near the root. */
export function DialogHost() {
  const pending = useSyncExternalStore(
    (l) => { listeners.add(l); return () => { listeners.delete(l); }; },
    () => current,
    () => null,
  );
  return pending ? <DialogView key={pending.spec.title + pending.spec.message} pending={pending} /> : null;
}

export function DialogView({ pending }: { pending: Pending }) {
  const { spec, done } = pending;
  const [text, setText] = useState(spec.number ? String(spec.number.initial) : "");
  const count = spec.number ? parseCount(text, spec.number.min, spec.number.max) : null;
  const valid = !spec.number || count !== null;
  const accept = () => { if (valid) done(spec.number ? count : true); };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") done(spec.number ? null : false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [done, spec.number]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => done(spec.number ? null : false)}>
      <div role="dialog" aria-modal="true" aria-label={spec.title}
        className="w-full max-w-md rounded-xl border border-slate-700/60 bg-slate-900 p-5 shadow-2xl shadow-black/50"
        onClick={(e) => e.stopPropagation()}>
        <h2 className="text-base font-semibold text-slate-100">{spec.title}</h2>
        <p className="mt-2 text-sm text-slate-300">{spec.message}</p>
        {spec.number && (
          <label className="mt-3 block text-sm">{spec.number.label}
            <input autoFocus type="number" className={inputClass} value={text} min={spec.number.min} max={spec.number.max}
              onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") accept(); }} />
          </label>
        )}
        <div className="mt-5 flex justify-end gap-2">
          {/* A destructive question starts on Cancel, so an Enter pressed by accident cannot confirm it. */}
          <Button autoFocus={!!spec.danger && !spec.number} variant="outline" onClick={() => done(spec.number ? null : false)}>Cancel</Button>
          <Button autoFocus={!spec.number && !spec.danger} variant={spec.danger ? "danger" : "default"} disabled={!valid} onClick={accept}>
            {spec.confirmLabel ?? "Confirm"}
          </Button>
        </div>
      </div>
    </div>
  );
}
