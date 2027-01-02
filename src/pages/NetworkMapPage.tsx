import { Link } from "react-router-dom";
import { useMemo, useRef, useState, type DragEvent, type PointerEvent } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { useNetworkMap } from "@/api/hooks";
import type { NetObject } from "@/api/types";
import { clusterLines, hostNetworks, layoutVirtual, overlayColour, overlayLines, virtualMembership } from "@/network/virtual";
import { useAuth } from "@/auth/AuthContext";
import { Button, Card, ErrorState, Loading } from "@/components/ui";
import { layoutNetwork } from "@/network/layout";
import { ClusterPanel, DevicePanel, deviceTitle, GuestPanel, HypervisorPanel, NodePanel, NodeVirtual, OverlayPanel, primaryAddress, SegmentPanel, segmentLabel } from "@/network/panels";
import { guestForNode, hostForNode, layoutMachines, machineLines } from "@/network/machines";
import { fetchNetObjects, useNetObjectMutations, useNetObjects } from "@/network/hooks";
import { keyPick } from "@/network/keyPick";
import { moveFailureMessage, sendInOrder } from "@/network/moves";
import ObjectModal, { applyEdit, diffEdit, type ModalResult, type ModalTarget } from "@/network/ObjectModal";
import { hitGroup, isGroup, KINDS, proposedCount, summary, type ToolItem } from "@/network/objects";
import Toolbox, { DRAG_TYPE } from "@/network/Toolbox";
import ProxmoxCard from "@/network/ProxmoxCard";
import UnifiCard from "@/network/UnifiCard";

type Selection = { type: "host"; id: string } | { type: "guest"; host: string; vmid: number } | { type: "cluster"; id: number } | { type: "overlay"; id: string } | { type: "node"; id: number } | { type: "segment"; id: string } | { type: "device"; id: string } | { type: "object"; id: number } | null;
type Drag = { id: number; mode: "move" | "resize"; sx: number; sy: number; dx: number; dy: number };
type Pending = ModalTarget & { x: number; y: number };

export default function NetworkMapPage() {
  const { data, isLoading, error } = useNetworkMap();
  const { data: objects = [] } = useNetObjects();
  const m = useNetObjectMutations();
  const { can } = useAuth();
  const canEdit = can("operator");
  const [edit, setEdit] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);
  const [sel, setSel] = useState<Selection>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [layers, setLayers] = useState({ clusters: true, overlays: true, machines: true });
  const svgRef = useRef<SVGSVGElement>(null);
  // Pointer capture sends the click that ends a drag to the svg; it must not clear the selection.
  const swallowClick = useRef(false);
  const layout = useMemo(() => (data ? layoutNetwork(data) : null), [data]);
  const virt = useMemo(() => (data && layout ? layoutVirtual(data, layout.height + 28, layout.width) : null), [data, layout]);

  if (isLoading) return <Loading />;
  if (error) return <ErrorState error={error} />;
  if (!data || !layout || !virt) return null;

  const editing = edit && canEdit;
  const proposed = proposedCount(objects);
  const bands = layers.clusters ? virt.clusters : [];
  const clusterBottom = bands.length ? virt.height : layout.height;
  const mach = layers.machines ? layoutMachines(data, clusterBottom + 28, layout.width) : { bands: [], height: clusterBottom };
  const contentBottom = mach.bands.length ? mach.height : clusterBottom;
  const hypervisors = data.hypervisors ?? [];
  const overlays = data.overlays ?? [];
  const bottom = Math.max(contentBottom, ...objects.map((o) => o.y + o.h)) + (editing ? 260 : 24);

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
    const y = at?.y ?? contentBottom + 30 + Math.floor(objects.length / 3) * 170;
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
      const { id } = pending.existing;
      // Apply the edit to the object as it is now, not to the copy the dialog opened with: it may have been moved or
      // changed meanwhile, and only what the person edited should be written.
      void (async () => {
        try {
          const latest = (await fetchNetObjects()).find((o) => o.id === id);
          if (!latest) { setSaveError("This object was removed while you were editing it. Close the dialog and look at the map again."); return; }
          setSaveError(null);
          m.update.mutate(applyEdit(latest, r.changes ?? diffEdit(pending.existing as NetObject, r)), { onSuccess: done });
        } catch (e) {
          setSaveError(`Could not check the object before saving: ${e instanceof Error ? e.message : String(e)}. What you typed is still here.`);
        }
      })();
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
    const steps = [{ label: o.name, update: { ...base, id: o.id, x: moved.x, y: moved.y, w: o.w, h: o.h, parent_id: isGroup(o.kind) ? o.parent_id : parent?.id } }];
    if (isGroup(o.kind)) {
      for (const c of objects.filter((c) => c.parent_id === o.id)) {
        steps.push({ label: c.name, update: { kind: c.kind, name: c.name, links: c.links, config: c.config, parent_id: c.parent_id, id: c.id, x: c.x + d.dx, y: c.y + d.dy, w: c.w, h: c.h } });
      }
    }
    // One at a time, so a failure is not hidden by the success that follows it.
    setMoveError(null);
    void sendInOrder(steps, (u) => m.update.mutateAsync(u)).then((failed) => setMoveError(moveFailureMessage(steps.length, failed)));
  }

  const node = sel?.type === "node" ? data.nodes.find((n) => n.id === sel.id) : undefined;
  const segment = sel?.type === "segment" ? data.segments.find((s) => s.id === sel.id) : undefined;
  const device = sel?.type === "device" ? data.devices.find((d) => d.id === sel.id) : undefined;
  const cluster = sel?.type === "cluster" ? (data.clusters ?? []).find((c) => c.id === sel.id) : undefined;
  const overlay = sel?.type === "overlay" ? overlays.find((o) => o.id === sel.id) : undefined;
  const host = sel?.type === "host" ? hypervisors.find((h) => h.id === sel.id) : sel?.type === "guest" ? hypervisors.find((h) => h.id === sel.host) : undefined;
  const guest = sel?.type === "guest" ? host?.guests.find((g) => g.vmid === sel.vmid) : undefined;
  const segmentName = (id: string) => { const s = data.segments.find((x) => x.id === id); return s ? segmentLabel(s) : id; };
  const nodeName = (id: number) => data.nodes.find((n) => n.id === id)?.name ?? `node ${id}`;
  const clusterNodeIds = new Set(cluster ? cluster.nodes.flatMap((n) => (n.node_id !== undefined ? [n.node_id] : [])) : []);
  const overlayNodeIds = new Set(overlay ? overlay.members.map((m) => m.node_id) : []);
  const object = sel?.type === "object" ? objects.find((o) => o.id === sel.id) : undefined;
  const groups = objects.filter((o) => isGroup(o.kind));
  const chips = objects.filter((o) => !isGroup(o.kind));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Network</h1>
          <p className="text-sm text-slate-400">How your nodes are connected, as the nodes themselves report it. {editing ? "Drag things in from the toolbox to sketch a change." : "Click anything for details."}</p>
          {can("admin") && <p className="mt-1 text-sm text-slate-400">Nodes on another network? <Link className="underline" to="/discovery">Find nodes across networks</Link></p>}
        </div>
        <div className="flex items-center gap-2">
          {proposed > 0 && <span className="text-sm text-violet-300">{proposed} proposed change{proposed === 1 ? "" : "s"}</span>}
          {proposed > 0 && canEdit && <Button variant="outline" onClick={() => m.discard.mutate()} disabled={m.discard.isPending}>Discard</Button>}
          {proposed > 0 && canEdit && <Button onClick={() => m.commit.mutate()} disabled={m.commit.isPending}>Save plan</Button>}
          {canEdit && <Button variant={editing ? "default" : "outline"} onClick={() => setEdit(!edit)}>{editing ? "Done editing" : "Edit"}</Button>}
        </div>
      </div>
      {((data.clusters ?? []).length > 0 || overlays.length > 0 || hypervisors.length > 0) && (
        <div className="flex flex-wrap items-center gap-2 text-sm" aria-label="Layers">
          <span className="text-slate-400">Layers</span>
          <span className="rounded-full bg-slate-800 px-3 py-1 text-slate-300">Physical</span>
          {(data.clusters ?? []).length > 0 && (
            <button type="button" aria-pressed={layers.clusters} onClick={() => setLayers({ ...layers, clusters: !layers.clusters })}
              className={`rounded-full px-3 py-1 ring-1 ring-inset ${layers.clusters ? "bg-teal-400/10 text-teal-200 ring-teal-400/40" : "text-slate-500 ring-slate-700"}`}>Clusters</button>
          )}
          {hypervisors.length > 0 && (
            <button type="button" aria-pressed={layers.machines} onClick={() => setLayers({ ...layers, machines: !layers.machines })}
              className={`rounded-full px-3 py-1 ring-1 ring-inset ${layers.machines ? "bg-orange-400/10 text-orange-200 ring-orange-400/40" : "text-slate-500 ring-slate-700"}`}>Machines</button>
          )}
          {overlays.length > 0 && (
            <button type="button" aria-pressed={layers.overlays} onClick={() => setLayers({ ...layers, overlays: !layers.overlays })}
              className={`rounded-full px-3 py-1 ring-1 ring-inset ${layers.overlays ? "bg-fuchsia-400/10 text-fuchsia-200 ring-fuchsia-400/40" : "text-slate-500 ring-slate-700"}`}>Tunnels</button>
          )}
          {layers.overlays && overlays.map((o) => (
            <button key={o.id} type="button" onClick={() => setSel({ type: "overlay", id: o.id })}
              className="flex items-center gap-1.5 rounded-full px-3 py-1 text-slate-200 ring-1 ring-inset ring-slate-700 hover:bg-slate-800">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: overlayColour(o, overlays) }} />{o.label} <span className="text-slate-500">{o.members.length}</span>
            </button>
          ))}
        </div>
      )}
      <div className={editing ? "grid gap-4 lg:grid-cols-[210px_1fr_290px]" : "grid gap-4 lg:grid-cols-[1fr_300px]"}>
        {editing && <Card title="Toolbox" className="max-h-[80vh] overflow-y-auto"><Toolbox onPick={(i) => startAdd(i)} /></Card>}
        <Card className="overflow-x-auto">
          <div onDragOver={(e) => editing && e.preventDefault()} onDrop={onDrop}>
            <svg ref={svgRef} viewBox={`0 0 ${layout.width} ${bottom}`} className="w-full min-w-[640px] touch-none select-none" role="group" aria-label="Network map"
              onPointerMove={pointerMove} onPointerUp={pointerUp}
              onClick={() => { if (swallowClick.current) { swallowClick.current = false; return; } setSel(null); }}>
              {Object.entries(layout.segments).map(([id, b]) => {
                const seg = data.segments.find((s) => s.id === id);
                const vlan = seg?.kind === "vlan";
                const colour = vlan ? "#a78bfa" : id === "__unplaced" ? "#64748b" : "#38bdf8";
                return (
                  <g key={id} onClick={(e) => { e.stopPropagation(); if (seg) setSel({ type: "segment", id }); }} {...(seg ? keyPick(() => setSel({ type: "segment", id }), segmentLabel(seg)) : {})} className={seg ? "cursor-pointer" : ""}>
                    <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={12} fill={colour} fillOpacity={sel?.type === "segment" && sel.id === id ? 0.14 : 0.06} stroke={colour} strokeOpacity={0.6} strokeDasharray={vlan ? "6 4" : undefined} />
                    <text x={b.x + 14} y={b.y + 22} fill={colour} fontSize={12}>{seg ? segmentLabel(seg) : "Not reporting"}</text>
                  </g>
                );
              })}
              {bands.map((band) => {
                const picked = sel?.type === "cluster" && sel.id === band.cluster.id;
                return (
                  <g key={band.cluster.id} onClick={(e) => { e.stopPropagation(); setSel({ type: "cluster", id: band.cluster.id }); }} className="cursor-pointer">
                    <rect x={band.box.x} y={band.box.y} width={band.box.w} height={band.box.h} rx={12} fill="#2dd4bf" fillOpacity={picked ? 0.12 : 0.05} stroke="#2dd4bf" strokeOpacity={0.55} />
                    <text x={band.box.x + 14} y={band.box.y + 22} fill="#5eead4" fontSize={12}>⎈ {band.title}{band.cluster.error ? " · can't read it" : ""}</text>
                    <text x={band.box.x + band.box.w - 14} y={band.box.y + 22} textAnchor="end" fill="#8089b0" fontSize={11}>{[band.cluster.pod_cidr && `pods ${band.cluster.pod_cidr}`, band.cluster.service_cidr && `services ${band.cluster.service_cidr}`].filter(Boolean).join(" · ")}</text>
                    {band.chips.map((c) => (
                      <g key={c.key}>
                        <rect x={c.box.x} y={c.box.y} width={c.box.w} height={c.box.h} rx={8} fill="#0f1226" stroke={c.kind === "node" ? "#2dd4bf" : c.kind === "ingress" ? "#e879f9" : "#38bdf8"} strokeOpacity={0.6} opacity={c.kind === "node" && c.ready === false ? 0.6 : 1} />
                        <text x={c.box.x + 10} y={c.box.y + 18} fill="#e4e8fb" fontSize={12}>{c.label}</text>
                        <text x={c.box.x + 10} y={c.box.y + 34} fill="#8089b0" fontSize={10}>{c.sub}</text>
                      </g>
                    ))}
                  </g>
                );
              })}
              {mach.bands.map((band) => {
                const picked = (sel?.type === "host" && sel.id === band.host.id) || (sel?.type === "guest" && sel.host === band.host.id);
                return (
                  <g key={band.host.id}>
                    <g onClick={(e) => { e.stopPropagation(); setSel({ type: "host", id: band.host.id }); }} {...keyPick(() => setSel({ type: "host", id: band.host.id }), band.title)} className="cursor-pointer">
                      <rect x={band.box.x} y={band.box.y} width={band.box.w} height={band.box.h} rx={12} fill="#fb923c" fillOpacity={picked ? 0.12 : 0.05} stroke="#fb923c" strokeOpacity={0.55} />
                      <text x={band.box.x + 14} y={band.box.y + 22} fill="#fdba74" fontSize={12}>▣ {band.title}</text>
                      <text x={band.box.x + band.box.w - 14} y={band.box.y + 22} textAnchor="end" fill="#8089b0" fontSize={11}>{[band.host.ip, band.host.bridges.length ? `${band.host.bridges.length} bridge${band.host.bridges.length === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ")}</text>
                    </g>
                    {band.chips.map((c) => {
                      const g = c.guest;
                      const on = sel?.type === "guest" && sel.host === band.host.id && g && sel.vmid === g.vmid;
                      return (
                        <g key={c.key} onClick={(e) => { e.stopPropagation(); if (g) setSel({ type: "guest", host: band.host.id, vmid: g.vmid }); else setSel({ type: "host", id: band.host.id }); }}
                          {...keyPick(() => (g ? setSel({ type: "guest", host: band.host.id, vmid: g.vmid }) : setSel({ type: "host", id: band.host.id })), `${c.label} ${c.sub}`)} className="cursor-pointer" opacity={c.running ? 1 : 0.55}>
                          <rect x={c.box.x} y={c.box.y} width={c.box.w} height={c.box.h} rx={8} fill="#0f1226" stroke={on ? "#22d3ee" : g?.node_id !== undefined ? "#2dd4bf" : "#fb923c"} strokeOpacity={on ? 1 : 0.6} strokeWidth={on ? 2 : 1} strokeDasharray={g?.kind === "ct" ? "5 3" : undefined} />
                          <text x={c.box.x + 10} y={c.box.y + 18} fill="#e4e8fb" fontSize={12}>{c.label}</text>
                          <text x={c.box.x + 10} y={c.box.y + 34} fill="#8089b0" fontSize={10}>{c.sub}</text>
                        </g>
                      );
                    })}
                  </g>
                );
              })}
              {mach.bands.filter((b) => (sel?.type === "host" && sel.id === b.host.id) || (sel?.type === "guest" && sel.host === b.host.id)).flatMap((b) => machineLines(b, sel?.type === "guest" ? sel.vmid : undefined, layout.nodes, layout.segments)).map((l) => (
                <line key={l.key} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke="#fb923c" strokeWidth={1.5} strokeDasharray={l.dashed ? "4 4" : undefined} />
              ))}
              {cluster && bands.filter((b) => b.cluster.id === cluster.id).flatMap((b) => clusterLines(b, layout.nodes)).map((l) => (
                <line key={l.key} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke="#2dd4bf" strokeWidth={1.5} strokeDasharray="4 4" />
              ))}
              {layers.overlays && overlay && overlayLines(overlay, layout.nodes).map((l) => (
                <line key={l.key} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke={overlayColour(overlay, overlays)} strokeWidth={2} strokeDasharray="6 4" />
              ))}
              {groups.map((o0) => {
                const o = place(o0);
                const k = KINDS[o.kind];
                const picked = sel?.type === "object" && sel.id === o.id;
                return (
                  <g key={o.id} onPointerDown={(e) => objectDown(e, o0, "move")} onClick={(e) => e.stopPropagation()} {...keyPick(() => setSel({ type: "object", id: o.id }), o.name)} className={editing ? "cursor-move" : "cursor-pointer"}>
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
                <g key={g.key} onClick={(e) => { e.stopPropagation(); setSel({ type: "node", id: g.nodeId }); }} {...keyPick(() => setSel({ type: "node", id: g.nodeId }), g.label)} className="cursor-pointer">
                  <rect x={g.box.x} y={g.box.y} width={g.box.w} height={g.box.h} rx={8} fill="#a78bfa" fillOpacity={0.12} stroke="#a78bfa" strokeOpacity={0.6} />
                  <text x={g.box.x + 10} y={g.box.y + 19} fill="#ddd6fe" fontSize={11}>{g.label}</text>
                </g>
              ))}
              {data.devices.map((d) => {
                const b = layout.devices[d.id];
                return (
                  <g key={d.id} onClick={(e) => { e.stopPropagation(); setSel({ type: "device", id: d.id }); }} {...keyPick(() => setSel({ type: "device", id: d.id }), deviceTitle(d))} className="cursor-pointer">
                    <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={10} fill="#0f1226" stroke={sel?.type === "device" && sel.id === d.id ? "#22d3ee" : "#2a3050"} />
                    <text x={b.x + b.w / 2} y={b.y + 22} textAnchor="middle" fill="#e4e8fb" fontSize={13}>{deviceTitle(d).length > 22 ? `${deviceTitle(d).slice(0, 21)}…` : deviceTitle(d)}</text>
                    <text x={b.x + b.w / 2} y={b.y + 38} textAnchor="middle" fill={d.state && d.state.toUpperCase() !== "ONLINE" ? "#fbbf24" : "#8089b0"} fontSize={11}>{d.ip}{d.source === "unifi" ? " · UniFi" : ""}</text>
                  </g>
                );
              })}
              {data.nodes.map((n) => {
                const b = layout.nodes[n.id];
                const picked = sel?.type === "node" && sel.id === n.id;
                const ringed = clusterNodeIds.has(n.id) || overlayNodeIds.has(n.id);
                const dots = layers.overlays ? overlays.filter((o) => o.members.some((m) => m.node_id === n.id)) : [];
                return (
                  <g key={n.id} onClick={(e) => { e.stopPropagation(); setSel({ type: "node", id: n.id }); }} {...keyPick(() => setSel({ type: "node", id: n.id }), n.name)} className="cursor-pointer" opacity={n.reachable ? 1 : 0.55}>
                    <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={10} fill="#0f1226" stroke={picked ? "#22d3ee" : ringed ? "#2dd4bf" : "#2a3050"} strokeWidth={picked || ringed ? 2 : 1} />
                    {dots.map((o, i) => <circle key={o.id} cx={b.x + b.w - 12 - i * 12} cy={b.y + b.h - 12} r={4.5} fill={overlayColour(o, overlays)}><title>{o.label}</title></circle>)}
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
                  <g key={o.id} onPointerDown={(e) => objectDown(e, o0, "move")} onClick={(e) => e.stopPropagation()} {...keyPick(() => setSel({ type: "object", id: o.id }), o.name)} className={editing ? "cursor-move" : "cursor-pointer"}>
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
        <Card title={guest ? (guest.name || `${guest.kind} ${guest.vmid}`) : host ? host.name : cluster ? cluster.name : overlay ? overlay.label : node ? node.name : segment ? segmentLabel(segment) : device ? deviceTitle(device) : object ? object.name : "Details"}>
          {guest && host ? <GuestPanel host={host} guest={guest} segmentName={segmentName} nodeName={nodeName} /> : host ? <HypervisorPanel host={host} segmentName={segmentName} /> : cluster ? <ClusterPanel cluster={cluster} canChange={can("admin")} /> : overlay ? <OverlayPanel overlay={overlay} nodeName={nodeName} /> : node ? <><NodePanel node={node} /><div className="mt-3"><NodeVirtual {...virtualMembership(data, node.id)} hosted={hostNetworks(node)} machine={guestForNode(data, node.id)} runs={hostForNode(data, node.id)} /></div></> : segment ? <SegmentPanel seg={segment} count={data.links.filter((l) => l.to === segment.id && l.from.startsWith("node:")).length} /> : device ? <DevicePanel device={device} /> : object ? (
            <ObjectPanel o={object} canEdit={editing}
              onEdit={() => setPending({ item: { kind: object.kind, label: KINDS[object.kind].label, type: String(object.config.type ?? object.config.app ?? "") }, existing: object, x: object.x, y: object.y })}
              onDelete={() => { m.remove.mutate(object.id); setSel(null); }} />
          ) : <p className="text-sm text-slate-400">Pick a node, subnet or router. Solid lines are physical links, dashed purple lines are extra VLAN connections.</p>}
        </Card>
      </div>
      {can("admin") && <UnifiCard error={data.unifi?.error} />}
      {can("admin") && <ProxmoxCard error={data.proxmox?.error} />}
      {pending && <ObjectModal target={pending} onCancel={() => { setPending(null); setSaveError(null); }} onSave={save} error={saveError} />}
      {moveError ? <p role="alert" className="text-sm text-rose-300">{moveError}</p>
        : (m.create.isError || m.update.isError) && <p className="text-sm text-rose-300">Couldn't save that change: {String((m.create.error ?? m.update.error)?.message ?? "")}</p>}
    </div>
  );
}

function ObjectPanel({ o, canEdit, onEdit, onDelete }: { o: NetObject; canEdit: boolean; onEdit: () => void; onDelete: () => void }) {
  const rows = Object.entries(o.config ?? {}).filter(([k]) => k !== "type" && k !== "app");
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

