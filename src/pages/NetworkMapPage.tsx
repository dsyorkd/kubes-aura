import { useMemo, useRef, useState, type DragEvent, type PointerEvent } from "react";
import { Link } from "react-router-dom";
import { Pencil, Router as RouterIcon, Trash2 } from "lucide-react";
import { useNetworkMap } from "@/api/hooks";
import type { NetNode, NetObject, NetSegment } from "@/api/types";
import { useAuth } from "@/auth/AuthContext";
import { Button, Card, ErrorState, Loading, StatusBadge } from "@/components/ui";
import { layoutNetwork } from "@/network/layout";
import { useNetObjectMutations, useNetObjects } from "@/network/hooks";
import ObjectModal, { type ModalResult, type ModalTarget } from "@/network/ObjectModal";
import { hitGroup, isGroup, KINDS, proposedCount, summary, type ToolItem } from "@/network/objects";
import Toolbox, { DRAG_TYPE } from "@/network/Toolbox";

type Selection = { type: "node"; id: number } | { type: "segment"; id: string } | { type: "device"; id: string } | { type: "object"; id: number } | null;
type Drag = { id: number; mode: "move" | "resize"; sx: number; sy: number; dx: number; dy: number };
type Pending = ModalTarget & { x: number; y: number };

const LEARN: Record<string, string> = {
  lan: "A subnet is a group of addresses that can talk to each other directly. Nodes on the same subnet don't need a router between them.",
  vlan: "A VLAN splits one physical switch into separate virtual networks. Nodes on different VLANs can't see each other unless a router connects them.",
};

function segmentLabel(s: NetSegment) {
  return s.kind === "vlan" ? `VLAN ${s.vlan_id} · ${s.cidr}` : `LAN · ${s.cidr}`;
}

export default function NetworkMapPage() {
  const { data, isLoading, error } = useNetworkMap();
  const { data: objects = [] } = useNetObjects();
  const m = useNetObjectMutations();
  const { can } = useAuth();
  const canEdit = can("operator");
  const [edit, setEdit] = useState(false);
  const [sel, setSel] = useState<Selection>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  // Pointer capture sends the click that ends a drag to the svg; it must not clear the selection.
  const swallowClick = useRef(false);
  const layout = useMemo(() => (data ? layoutNetwork(data) : null), [data]);

  if (isLoading) return <Loading />;
  if (error) return <ErrorState error={error} />;
  if (!data || !layout) return null;

  const editing = edit && canEdit;
  const proposed = proposedCount(objects);
  const bottom = Math.max(layout.height, ...objects.map((o) => o.y + o.h)) + (editing ? 260 : 24);

  // Where an object is drawn, including the part of a drag still in flight.
  const place = (o: NetObject) => {
    if (!drag) return o;
    if (drag.id === o.id) return drag.mode === "move" ? { ...o, x: o.x + drag.dx, y: o.y + drag.dy } : { ...o, w: Math.max(140, o.w + drag.dx), h: Math.max(90, o.h + drag.dy) };
    if (drag.mode === "move" && o.parent_id === drag.id) return { ...o, x: o.x + drag.dx, y: o.y + drag.dy };
    return o;
  };

  function toSvg(clientX: number, clientY: number) {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: ((clientX - r.left) * layout!.width) / r.width, y: ((clientY - r.top) * bottom) / r.height };
  }

  function startAdd(item: ToolItem, at?: { x: number; y: number }) {
    const k = KINDS[item.kind];
    const x = at?.x ?? 40 + (objects.length % 3) * 320;
    const y = at?.y ?? layout!.height + 30 + Math.floor(objects.length / 3) * 170;
    const parent = hitGroup(objects, x, y);
    setPending({ item, parentId: parent?.id, x: k.group ? x : x - k.w / 2, y: k.group ? y : y - k.h / 2 });
  }

  function onDrop(e: DragEvent) {
    const raw = e.dataTransfer.getData(DRAG_TYPE);
    if (!raw || !editing) return;
    e.preventDefault();
    const at = toSvg(e.clientX, e.clientY);
    startAdd(JSON.parse(raw) as ToolItem, at);
  }

  function save(r: ModalResult) {
    if (!pending) return;
    const k = KINDS[pending.item.kind];
    const done = () => setPending(null);
    if (pending.existing) {
      m.update.mutate({ ...pending.existing, name: r.name, config: r.config, parent_id: r.parent_id, kind: pending.existing.kind }, { onSuccess: done });
    } else {
      m.create.mutate({ kind: pending.item.kind, name: r.name, x: pending.x, y: pending.y, w: k.w, h: k.h, config: r.config, parent_id: r.parent_id, links: [] }, {
        onSuccess: (o) => { done(); setSel({ type: "object", id: o.id }); },
      });
    }
  }

  function objectDown(e: PointerEvent, o: NetObject, mode: Drag["mode"]) {
    e.stopPropagation();
    setSel({ type: "object", id: o.id });
    if (!editing) return;
    svgRef.current?.setPointerCapture(e.pointerId);
    swallowClick.current = true;
    const p = toSvg(e.clientX, e.clientY);
    setDrag({ id: o.id, mode, sx: p.x, sy: p.y, dx: 0, dy: 0 });
  }
  function pointerMove(e: PointerEvent) {
    if (!drag) return;
    const p = toSvg(e.clientX, e.clientY);
    setDrag({ ...drag, dx: p.x - drag.sx, dy: p.y - drag.sy });
  }
  function pointerUp() {
    if (!drag) return;
    const d = drag;
    setDrag(null);
    const o = objects.find((x) => x.id === d.id);
    if (!o || (Math.abs(d.dx) < 3 && Math.abs(d.dy) < 3)) return;
    const base = { kind: o.kind, name: o.name, links: o.links, config: o.config, parent_id: o.parent_id };
    if (d.mode === "resize") {
      m.update.mutate({ ...base, id: o.id, x: o.x, y: o.y, w: Math.max(140, o.w + d.dx), h: Math.max(90, o.h + d.dy) });
      return;
    }
    const moved = { ...o, x: o.x + d.dx, y: o.y + d.dy };
    const parent = isGroup(o.kind) ? undefined : hitGroup(objects, moved.x + o.w / 2, moved.y + o.h / 2, o.id);
    m.update.mutate({ ...base, id: o.id, x: moved.x, y: moved.y, w: o.w, h: o.h, parent_id: isGroup(o.kind) ? o.parent_id : parent?.id });
    if (isGroup(o.kind)) {
      objects.filter((c) => c.parent_id === o.id).forEach((c) =>
        m.update.mutate({ kind: c.kind, name: c.name, links: c.links, config: c.config, parent_id: c.parent_id, id: c.id, x: c.x + d.dx, y: c.y + d.dy, w: c.w, h: c.h }));
    }
  }

  const node = sel?.type === "node" ? data.nodes.find((n) => n.id === sel.id) : undefined;
  const segment = sel?.type === "segment" ? data.segments.find((s) => s.id === sel.id) : undefined;
  const device = sel?.type === "device" ? data.devices.find((d) => d.id === sel.id) : undefined;
  const object = sel?.type === "object" ? objects.find((o) => o.id === sel.id) : undefined;
  const groups = objects.filter((o) => isGroup(o.kind));
  const chips = objects.filter((o) => !isGroup(o.kind));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Network</h1>
          <p className="text-sm text-slate-400">How your nodes are connected, as the nodes themselves report it. {editing ? "Drag things in from the toolbox to sketch a change." : "Click anything for details."}</p>
        </div>
        <div className="flex items-center gap-2">
          {proposed > 0 && <span className="text-sm text-violet-300">{proposed} proposed change{proposed === 1 ? "" : "s"}</span>}
          {proposed > 0 && canEdit && <Button variant="outline" onClick={() => m.discard.mutate()} disabled={m.discard.isPending}>Discard</Button>}
          {proposed > 0 && canEdit && <Button onClick={() => m.commit.mutate()} disabled={m.commit.isPending}>Save plan</Button>}
          {canEdit && <Button variant={editing ? "default" : "outline"} onClick={() => setEdit(!edit)}>{editing ? "Done editing" : "Edit"}</Button>}
        </div>
      </div>
      <div className={editing ? "grid gap-4 lg:grid-cols-[210px_1fr_290px]" : "grid gap-4 lg:grid-cols-[1fr_300px]"}>
        {editing && <Card title="Toolbox" className="max-h-[80vh] overflow-y-auto"><Toolbox onPick={(i) => startAdd(i)} /></Card>}
        <Card className="overflow-x-auto">
          <div onDragOver={(e) => editing && e.preventDefault()} onDrop={onDrop}>
            <svg ref={svgRef} viewBox={`0 0 ${layout.width} ${bottom}`} className="w-full min-w-[640px] touch-none select-none" role="img" aria-label="Network map"
              onPointerMove={pointerMove} onPointerUp={pointerUp}
              onClick={() => { if (swallowClick.current) { swallowClick.current = false; return; } setSel(null); }}>
              {Object.entries(layout.segments).map(([id, b]) => {
                const seg = data.segments.find((s) => s.id === id);
                const vlan = seg?.kind === "vlan";
                const colour = vlan ? "#a78bfa" : id === "__unplaced" ? "#64748b" : "#38bdf8";
                return (
                  <g key={id} onClick={(e) => { e.stopPropagation(); if (seg) setSel({ type: "segment", id }); }} className={seg ? "cursor-pointer" : ""}>
                    <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={12} fill={colour} fillOpacity={sel?.type === "segment" && sel.id === id ? 0.14 : 0.06} stroke={colour} strokeOpacity={0.6} strokeDasharray={vlan ? "6 4" : undefined} />
                    <text x={b.x + 14} y={b.y + 22} fill={colour} fontSize={12}>{seg ? segmentLabel(seg) : "Not reporting"}</text>
                  </g>
                );
              })}
              {groups.map((o0) => {
                const o = place(o0);
                const k = KINDS[o.kind];
                const picked = sel?.type === "object" && sel.id === o.id;
                return (
                  <g key={o.id} onPointerDown={(e) => objectDown(e, o0, "move")} onClick={(e) => e.stopPropagation()} className={editing ? "cursor-move" : "cursor-pointer"}>
                    <rect x={o.x} y={o.y} width={o.w} height={o.h} rx={12} fill={k.colour} fillOpacity={picked ? 0.16 : 0.08} stroke={k.colour} strokeWidth={picked ? 2 : 1.5} strokeDasharray={o.proposed ? "7 5" : undefined} />
                    <text x={o.x + 14} y={o.y + 22} fill={k.colour} fontSize={12}>{o.proposed ? "NEW · " : ""}{k.glyph} {o.name}</text>
                    <text x={o.x + 14} y={o.y + 38} fill="#8089b0" fontSize={11}>{summary(o)}</text>
                    {editing && picked && <rect x={o.x + o.w - 12} y={o.y + o.h - 12} width={14} height={14} rx={3} fill={k.colour} className="cursor-nwse-resize" onPointerDown={(e) => objectDown(e, o0, "resize")} />}
                  </g>
                );
              })}
              {layout.lines.map((l) => (
                <line key={l.key} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke={l.dashed ? "#a78bfa" : "#64748b"} strokeWidth={2} strokeDasharray={l.dashed ? "5 4" : undefined} />
              ))}
              {chips.map((o0) => {
                const nb = o0.kind === "service" && typeof o0.config.node_id === "number" ? layout.nodes[o0.config.node_id] : undefined;
                if (!nb) return null;
                const o = place(o0);
                return <line key={`l${o.id}`} x1={o.x + o.w / 2} y1={o.y + o.h / 2} x2={nb.x + nb.w / 2} y2={nb.y + nb.h / 2} stroke="#34d399" strokeOpacity={0.6} strokeDasharray="4 4" />;
              })}
              {layout.guests.map((g) => (
                <g key={g.key} onClick={(e) => { e.stopPropagation(); setSel({ type: "node", id: g.nodeId }); }} className="cursor-pointer">
                  <rect x={g.box.x} y={g.box.y} width={g.box.w} height={g.box.h} rx={8} fill="#a78bfa" fillOpacity={0.12} stroke="#a78bfa" strokeOpacity={0.6} />
                  <text x={g.box.x + 10} y={g.box.y + 19} fill="#ddd6fe" fontSize={11}>{g.label}</text>
                </g>
              ))}
              {data.devices.map((d) => {
                const b = layout.devices[d.id];
                return (
                  <g key={d.id} onClick={(e) => { e.stopPropagation(); setSel({ type: "device", id: d.id }); }} className="cursor-pointer">
                    <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={10} fill="#0f1226" stroke={sel?.type === "device" && sel.id === d.id ? "#22d3ee" : "#2a3050"} />
                    <text x={b.x + b.w / 2} y={b.y + 22} textAnchor="middle" fill="#e4e8fb" fontSize={13}>Router</text>
                    <text x={b.x + b.w / 2} y={b.y + 38} textAnchor="middle" fill="#8089b0" fontSize={11}>{d.ip}</text>
                  </g>
                );
              })}
              {data.nodes.map((n) => {
                const b = layout.nodes[n.id];
                const picked = sel?.type === "node" && sel.id === n.id;
                return (
                  <g key={n.id} onClick={(e) => { e.stopPropagation(); setSel({ type: "node", id: n.id }); }} className="cursor-pointer" opacity={n.reachable ? 1 : 0.55}>
                    <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={10} fill="#0f1226" stroke={picked ? "#22d3ee" : "#2a3050"} strokeWidth={picked ? 2 : 1} />
                    <circle cx={b.x + 14} cy={b.y + 18} r={4} fill={n.reachable ? "#34d399" : "#64748b"} />
                    <text x={b.x + 26} y={b.y + 22} fill="#e4e8fb" fontSize={13}>{n.name}</text>
                    <text x={b.x + 14} y={b.y + 42} fill="#8089b0" fontSize={11}>{n.reachable ? primaryAddress(n) : "agent not answering"}</text>
                  </g>
                );
              })}
              {chips.map((o0) => {
                const o = place(o0);
                const k = KINDS[o.kind];
                const picked = sel?.type === "object" && sel.id === o.id;
                return (
                  <g key={o.id} onPointerDown={(e) => objectDown(e, o0, "move")} onClick={(e) => e.stopPropagation()} className={editing ? "cursor-move" : "cursor-pointer"}>
                    <rect x={o.x} y={o.y} width={o.w} height={o.h} rx={10} fill={o.proposed ? "#1a1233" : "#0f1226"} stroke={picked ? "#22d3ee" : k.colour} strokeWidth={picked ? 2 : 1.2} strokeDasharray={o.proposed ? "6 4" : undefined} />
                    <text x={o.x + 10} y={o.y + 19} fill="#e4e8fb" fontSize={12}><tspan fill={k.colour}>{k.glyph}</tspan> {o.name.length > 20 ? `${o.name.slice(0, 19)}…` : o.name}</text>
                    <text x={o.x + 10} y={o.y + 34} fill="#8089b0" fontSize={10}>{o.proposed ? "proposed · " : ""}{summary(o)}</text>
                  </g>
                );
              })}
              {editing && objects.length === 0 && (
                <text x={layout.width / 2} y={layout.height + 70} textAnchor="middle" fill="#64748b" fontSize={13}>Drag a VLAN, load balancer or service in from the toolbox, or tap one to add it.</text>
              )}
            </svg>
          </div>
        </Card>
        <Card title={node ? node.name : segment ? segmentLabel(segment) : device ? "Router" : object ? object.name : "Details"}>
          {node ? <NodePanel node={node} /> : segment ? <SegmentPanel seg={segment} count={data.links.filter((l) => l.to === segment.id && l.from.startsWith("node:")).length} /> : device ? (
            <div className="space-y-2 text-sm">
              <p className="flex items-center gap-2"><RouterIcon className="h-4 w-4 text-cyan-300" /> {device.ip}</p>
              {device.mac && <p className="font-mono text-xs text-slate-400">{device.mac}</p>}
              <p className="text-slate-400">Found because your nodes use this address as their default gateway. We can see it but not configure it.</p>
            </div>
          ) : object ? (
            <ObjectPanel o={object} canEdit={editing}
              onEdit={() => setPending({ item: { kind: object.kind, label: KINDS[object.kind].label, type: String(object.config.type ?? object.config.app ?? "") }, existing: object, x: object.x, y: object.y })}
              onDelete={() => { m.remove.mutate(object.id); setSel(null); }} />
          ) : <p className="text-sm text-slate-400">Pick a node, subnet or router. Solid lines are physical links, dashed purple lines are extra VLAN connections.</p>}
        </Card>
      </div>
      {pending && <ObjectModal target={pending} onCancel={() => setPending(null)} onSave={save} />}
      {(m.create.isError || m.update.isError) && <p className="text-sm text-rose-300">Couldn't save that change: {String((m.create.error ?? m.update.error)?.message ?? "")}</p>}
    </div>
  );
}

function ObjectPanel({ o, canEdit, onEdit, onDelete }: { o: NetObject; canEdit: boolean; onEdit: () => void; onDelete: () => void }) {
  const rows = Object.entries(o.config).filter(([k]) => k !== "type" && k !== "app");
  return (
    <div className="space-y-3 text-sm">
      <div className="flex items-center justify-between">
        <span className="text-slate-400">{KINDS[o.kind]?.label}{o.config.type || o.config.app ? ` · ${String(o.config.type ?? o.config.app)}` : ""}</span>
        <span className={o.proposed ? "rounded-full bg-violet-400/10 px-2 py-0.5 text-xs text-violet-300 ring-1 ring-inset ring-violet-400/30" : "text-xs text-slate-500"}>{o.proposed ? "proposed" : "saved"}</span>
      </div>
      {rows.map(([k, v]) => <p key={k} className="flex justify-between gap-3"><span className="text-slate-400">{k.replace(/_/g, " ")}</span><span className="text-right text-slate-100">{Array.isArray(v) ? v.join(", ") : String(v)}</span></p>)}
      {canEdit && (
        <div className="flex gap-2 pt-1">
          <Button variant="outline" onClick={onEdit}><Pencil className="h-4 w-4" /> Edit</Button>
          <Button variant="outline" onClick={onDelete}><Trash2 className="h-4 w-4" /> Delete</Button>
        </div>
      )}
    </div>
  );
}

function primaryAddress(n: NetNode) {
  for (const i of n.interfaces) if (i.up && i.kind !== "virtual" && i.kind !== "tunnel") for (const a of i.addresses) if (a.includes(".")) return a.split("/")[0];
  return n.ip_address;
}

function NodePanel({ node }: { node: NetNode }) {
  return (
    <div className="space-y-3 text-sm">
      <div className="flex items-center justify-between"><StatusBadge status={node.status} /><Link className="text-cyan-300 hover:underline" to={`/nodes/${node.id}`}>Open node</Link></div>
      {node.gateway && <p className="text-slate-400">Gateway <span className="text-slate-100">{node.gateway}</span></p>}
      {node.dns_servers && node.dns_servers.length > 0 && <p className="text-slate-400">DNS <span className="text-slate-100">{node.dns_servers.join(", ")}</span></p>}
      {node.interfaces.length === 0 && <p className="text-slate-400">This node's agent isn't answering, so its interfaces are unknown.</p>}
      {node.interfaces.map((i) => (
        <div key={i.name} className="rounded-lg border border-slate-700/60 p-2">
          <div className="flex items-center justify-between"><span className="font-mono text-slate-100">{i.name}</span><span className="text-xs text-slate-400">{i.kind}{i.vlan_id ? ` ${i.vlan_id}` : ""} · {i.up ? "up" : "down"}</span></div>
          {i.addresses.filter((a) => a.includes(".")).map((a) => <div key={a} className="font-mono text-xs text-slate-300">{a}</div>)}
          <div className="text-xs text-slate-500">{[i.speed_mbps ? `${i.speed_mbps} Mbps` : "", `MTU ${i.mtu}`].filter(Boolean).join(" · ")}</div>
        </div>
      ))}
    </div>
  );
}

function SegmentPanel({ seg, count }: { seg: NetSegment; count: number }) {
  return (
    <div className="space-y-2 text-sm">
      <p className="text-slate-400">{count} node{count === 1 ? "" : "s"} attached{seg.gateway ? <> · gateway <span className="text-slate-100">{seg.gateway}</span></> : null}</p>
      <div className="rounded-lg border border-slate-700/60 bg-slate-950/60 p-3 text-slate-300"><b className="text-cyan-300">Learn: {seg.kind === "vlan" ? "what is a VLAN?" : "what is a subnet?"}</b><br />{LEARN[seg.kind]}</div>
    </div>
  );
}
