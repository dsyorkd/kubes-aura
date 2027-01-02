import { useState } from "react";
import clsx from "clsx";
import type { PiNode } from "@/api/types";
import { ramLabel, verdict, type NodePlan } from "./placement";

/** The node a pointer is over, read from the drop targets under it: a node's id, "auto" for the tray, or undefined. */
export function dropTarget(under: Element[]): number | "auto" | undefined {
  for (const el of under) {
    const hit = el.closest?.("[data-drop]");
    const v = hit?.getAttribute("data-drop");
    if (v === "auto") return "auto";
    if (v && /^\d+$/.test(v)) return Number(v);
  }
  return undefined;
}

interface Drag { index: number; x: number; y: number; dx: number; dy: number; over?: number | "auto" }

/**
 * A board of the nodes you have, with each part of the project sitting on the node it will run on. Drag a part onto
 * another node to move it there, or onto the tray to let the page choose again. It only changes the pins the
 * placement already takes, so the fit checks and the build are the ones the lists below use; the lists stay as the
 * keyboard way to do the same thing.
 */
export default function PlacementBoard({ plan, nodes, onPlace }: { plan: NodePlan; nodes: PiNode[]; onPlace: (index: number, nodeId: number | undefined) => void }) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const under = (e: { clientX: number; clientY: number }) => dropTarget(document.elementsFromPoint?.(e.clientX, e.clientY) ?? []);

  function down(e: React.PointerEvent<HTMLElement>, index: number) {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDrag({ index, x: e.clientX, y: e.clientY, dx: 0, dy: 0 });
  }
  function move(e: React.PointerEvent<HTMLElement>) {
    if (drag) setDrag({ ...drag, dx: e.clientX - drag.x, dy: e.clientY - drag.y, over: under(e) });
  }
  function up(e: React.PointerEvent<HTMLElement>) {
    if (!drag) return;
    const d = drag;
    setDrag(null);
    if (Math.abs(d.dx) < 4 && Math.abs(d.dy) < 4) return; // a click, not a drag
    const to = under(e);
    if (to === undefined) return;
    onPlace(d.index, to === "auto" ? undefined : to);
  }

  const chip = (i: number) => {
    const p = plan.placed[i];
    const bad = !!p.problem || !p.node;
    const dragging = drag?.index === i;
    return (
      <li key={i} onPointerDown={(e) => down(e, i)} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)}
        aria-label={`${p.component.role} ${i + 1}${p.node ? ` on ${p.node.name}` : ", no node yet"}`} title={p.problem}
        style={{ touchAction: "none", transform: dragging ? `translate(${drag.dx}px, ${drag.dy}px)` : undefined }}
        className={clsx("relative cursor-grab select-none list-none rounded-md border px-2 py-1 text-xs active:cursor-grabbing",
          p.pinned ? "border-solid" : "border-dashed", bad ? "border-amber-500/60 dark:text-amber-300" : "border-indigo-400/60 dark:text-indigo-200", dragging && "z-10 opacity-80 shadow-lg")}>
        <span className="capitalize">{p.component.role}</span>
        {p.node && !p.problem && <span className="ml-1 text-[10px] text-slate-500">{verdict(p.component, p.node).ok ? "fits" : ""}</span>}
      </li>
    );
  };
  const on = (id: number | undefined) => plan.placed.map((p, i) => ({ p, i })).filter(({ p }) => p.node?.id === id);

  return (
    <div className="space-y-2" aria-label="Placement board">
      <p className="text-xs text-slate-500">Drag a part onto the node that should run it. A dashed part is placed for you; moving it pins it there.</p>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {nodes.map((n) => (
          <div key={n.id} data-drop={n.id} aria-label={`Node ${n.name}`}
            className={clsx("min-h-20 rounded-lg border p-2 dark:bg-slate-900", drag?.over === n.id ? "border-violet-400 bg-violet-500/10" : "dark:border-slate-700")}>
            <div className="mb-1 flex items-baseline justify-between text-xs"><span className="font-medium">{n.name}</span><span className="text-slate-500">{ramLabel(n.memory)}</span></div>
            <ul className="flex flex-wrap gap-1">{on(n.id).map(({ i }) => chip(i))}</ul>
          </div>
        ))}
        <div data-drop="auto" aria-label="No node yet"
          className={clsx("min-h-20 rounded-lg border border-dashed p-2", drag?.over === "auto" ? "border-violet-400 bg-violet-500/10" : "dark:border-slate-700")}>
          <div className="mb-1 text-xs text-slate-500">No node yet. Drop a part here to let the page choose.</div>
          <ul className="flex flex-wrap gap-1">{on(undefined).map(({ i }) => chip(i))}</ul>
        </div>
      </div>
    </div>
  );
}
