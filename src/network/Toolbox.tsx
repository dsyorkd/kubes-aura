import { useState } from "react";
import { Search } from "lucide-react";
import { useAppStatus, useNodes } from "@/api/hooks";
import { inputClass } from "@/components/ui";
import { KINDS, SERVICE_CATALOG, TOOLBOX, type ToolItem } from "./objects";

export const DRAG_TYPE = "application/x-pi-network-item";

function Tool({ item, onPick, hint }: { item: ToolItem; onPick: (i: ToolItem) => void; hint?: string }) {
  const k = KINDS[item.kind];
  return (
    <button
      draggable
      onDragStart={(e) => { e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(item)); e.dataTransfer.effectAllowed = "copy"; }}
      onClick={() => onPick(item)}
      className="mb-1.5 flex w-full cursor-grab items-center gap-2 rounded-lg border border-slate-700/70 bg-slate-900/70 px-2.5 py-1.5 text-left text-sm text-slate-200 hover:border-cyan-400/50 active:cursor-grabbing"
    >
      <span style={{ color: k?.colour }} aria-hidden>{k?.glyph}</span>
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {hint && <span className="text-[10px] text-slate-500">{hint}</span>}
    </button>
  );
}

function ExistingRow({ nodeId, nodeName, app, label, onPick }: { nodeId: number; nodeName: string; app: string; label: string; onPick: (i: ToolItem) => void }) {
  const { data } = useAppStatus(nodeId, app);
  if (!data || data.phase === "not_deployed") return null;
  return <Tool item={{ kind: "service", type: app, label: `${label} on ${nodeName}`, existingNodeId: nodeId }} onPick={onPick} hint={data.phase} />;
}

/** Drag items onto the canvas, or tap one to add it. Services come from a searchable picker. */
export default function Toolbox({ onPick }: { onPick: (i: ToolItem) => void }) {
  const [tab, setTab] = useState<"new" | "existing">("new");
  const [q, setQ] = useState("");
  const nodes = useNodes().data?.nodes ?? [];
  const match = (s: string) => s.toLowerCase().includes(q.trim().toLowerCase());

  return (
    <div className="space-y-4 text-sm">
      {TOOLBOX.map((sec) => (
        <div key={sec.title}>
          <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{sec.title}</h3>
          {sec.items.map((i) => <Tool key={i.label} item={i} onPick={onPick} />)}
        </div>
      ))}
      <div>
        <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Services</h3>
        <div className="relative mb-2">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input aria-label="Search services" className={`${inputClass} !mt-0 pl-8`} placeholder="Search services" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="mb-2 flex gap-1 text-xs">
          {(["new", "existing"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`rounded-md px-2.5 py-1 ${tab === t ? "bg-slate-700 text-white" : "text-slate-400 hover:text-slate-200"}`}>{t === "new" ? "New" : "Existing"}</button>
          ))}
        </div>
        {tab === "new"
          ? SERVICE_CATALOG.filter((s) => match(s.label) || match(s.blurb)).map((s) => <Tool key={s.app} item={{ kind: "service", type: s.app, label: s.label }} onPick={onPick} hint="new" />)
          : nodes.flatMap((n) => SERVICE_CATALOG.filter((s) => match(s.label) || match(n.name)).map((s) => (
              <ExistingRow key={`${n.id}-${s.app}`} nodeId={n.id} nodeName={n.name} app={s.app} label={s.label} onPick={onPick} />
            )))}
      </div>
    </div>
  );
}
