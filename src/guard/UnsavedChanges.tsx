import { useEffect, useRef, type ReactNode } from "react";
import { useBlocker } from "react-router-dom";
import { Button } from "@/components/ui";
import { EditTracker } from "./edits";
import { onSaved } from "./saved";

// Every mounted UnsavedScope registers here. The guard below asks them all, so one dialog and one page-close warning
// cover every form, and a form needs nothing of its own.
const scopes = new Set<EditTracker>();

/** True when any form on the page holds edits that were not saved. */
export const hasUnsavedEdits = () => [...scopes].some((t) => t.dirty());

/**
 * Wraps a part of the page (such as a node's section) so typing in its fields counts as an edit until it is saved.
 * By default it adds nothing to the layout; pass className when the parts need spacing of their own.
 */
export function UnsavedScope({ children, className = "contents" }: { children: ReactNode; className?: string }) {
  const tracker = useRef<EditTracker>();
  tracker.current ??= new EditTracker();
  useEffect(() => {
    const t = tracker.current!;
    scopes.add(t);
    const stop = onSaved(() => t.clear());
    return () => { scopes.delete(t); stop(); };
  }, []);
  return (
    <div className={className}
      onFocusCapture={(e) => tracker.current!.focus(e.target)}
      onInputCapture={(e) => tracker.current!.edit(e.target)}
      onChangeCapture={(e) => tracker.current!.edit(e.target)}>
      {children}
    </div>
  );
}

/**
 * Asks before the person leaves a page that holds unsaved edits: by a link or a tab inside the app, the back button,
 * reloading or closing the tab. The app's own dialog is used for the first two; the browser shows its own notice for
 * the last, since a page may not draw over one. Mount it once, inside the router.
 */
export function UnsavedGuard() {
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search) && hasUnsavedEdits());
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (!hasUnsavedEdits()) return;
      e.preventDefault();
      e.returnValue = ""; // some browsers need a value before they show the notice
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);
  if (blocker.state !== "blocked") return null;
  return <LeaveDialog onStay={() => blocker.reset()} onLeave={() => blocker.proceed()} />;
}

function LeaveDialog({ onStay, onLeave }: { onStay: () => void; onLeave: () => void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onStay(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onStay]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center">
      <div role="alertdialog" aria-modal="true" aria-label="Leave without saving?" className="w-full max-w-md rounded-xl border border-slate-600 bg-slate-900 p-4 shadow-xl">
        <p className="text-sm text-slate-200">You have changes that were not saved. If you leave now, they are lost.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button autoFocus onClick={onStay}>Stay and keep editing</Button>
          <Button variant="outline" onClick={onLeave}>Leave without saving</Button>
        </div>
      </div>
    </div>
  );
}
