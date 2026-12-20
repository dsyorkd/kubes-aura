import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Router as RouterIcon } from "lucide-react";
import { useNetworkMap } from "@/api/hooks";
import type { NetNode, NetSegment } from "@/api/types";
import { Card, Empty, ErrorState, Loading, StatusBadge } from "@/components/ui";
import { layoutNetwork } from "@/network/layout";

type Selection = { type: "node"; id: number } | { type: "segment"; id: string } | { type: "device"; id: string } | null;

const LEARN: Record<string, string> = {
  lan: "A subnet is a group of addresses that can talk to each other directly. Nodes on the same subnet don't need a router between them.",
  vlan: "A VLAN splits one physical switch into separate virtual networks. Nodes on different VLANs can't see each other unless a router connects them.",
};

function segmentLabel(s: NetSegment) {
  return s.kind === "vlan" ? `VLAN ${s.vlan_id} · ${s.cidr}` : `LAN · ${s.cidr}`;
}

export default function NetworkMapPage() {
  const { data, isLoading, error } = useNetworkMap();
  const [sel, setSel] = useState<Selection>(null);
  const layout = useMemo(() => (data ? layoutNetwork(data) : null), [data]);

  if (isLoading) return <Loading />;
  if (error) return <ErrorState error={error} />;
  if (!data || !layout) return null;
  if (data.nodes.length === 0) return <Empty>No nodes yet. Add a node and its network will show up here.</Empty>;

  const node = sel?.type === "node" ? data.nodes.find((n) => n.id === sel.id) : undefined;
  const segment = sel?.type === "segment" ? data.segments.find((s) => s.id === sel.id) : undefined;
  const device = sel?.type === "device" ? data.devices.find((d) => d.id === sel.id) : undefined;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Network</h1>
        <p className="text-sm text-slate-400">How your nodes are connected, as the nodes themselves report it. Click anything for details.</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <Card className="overflow-x-auto">
          <svg viewBox={`0 0 ${layout.width} ${layout.height}`} className="w-full min-w-[640px]" role="img" aria-label="Network map">
            {Object.entries(layout.segments).map(([id, b]) => {
              const seg = data.segments.find((s) => s.id === id);
              const vlan = seg?.kind === "vlan";
              const colour = vlan ? "#a78bfa" : id === "__unplaced" ? "#64748b" : "#38bdf8";
              return (
                <g key={id} onClick={() => seg && setSel({ type: "segment", id })} className={seg ? "cursor-pointer" : ""}>
                  <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={12} fill={colour} fillOpacity={sel?.type === "segment" && sel.id === id ? 0.14 : 0.06} stroke={colour} strokeOpacity={0.6} strokeDasharray={vlan ? "6 4" : undefined} />
                  <text x={b.x + 14} y={b.y + 22} fill={colour} fontSize={12}>{seg ? segmentLabel(seg) : "Not reporting"}</text>
                </g>
              );
            })}
            {layout.lines.map((l) => (
              <line key={l.key} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke={l.dashed ? "#a78bfa" : "#64748b"} strokeWidth={2} strokeDasharray={l.dashed ? "5 4" : undefined} />
            ))}
            {layout.guests.map((g) => (
              <g key={g.key} onClick={() => setSel({ type: "node", id: g.nodeId })} className="cursor-pointer">
                <rect x={g.box.x} y={g.box.y} width={g.box.w} height={g.box.h} rx={8} fill="#a78bfa" fillOpacity={0.12} stroke="#a78bfa" strokeOpacity={0.6} />
                <text x={g.box.x + 10} y={g.box.y + 19} fill="#ddd6fe" fontSize={11}>{g.label}</text>
              </g>
            ))}
            {data.devices.map((d) => {
              const b = layout.devices[d.id];
              return (
                <g key={d.id} onClick={() => setSel({ type: "device", id: d.id })} className="cursor-pointer">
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
                <g key={n.id} onClick={() => setSel({ type: "node", id: n.id })} className="cursor-pointer" opacity={n.reachable ? 1 : 0.55}>
                  <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={10} fill="#0f1226" stroke={picked ? "#22d3ee" : "#2a3050"} strokeWidth={picked ? 2 : 1} />
                  <circle cx={b.x + 14} cy={b.y + 18} r={4} fill={n.reachable ? "#34d399" : "#64748b"} />
                  <text x={b.x + 26} y={b.y + 22} fill="#e4e8fb" fontSize={13}>{n.name}</text>
                  <text x={b.x + 14} y={b.y + 42} fill="#8089b0" fontSize={11}>{n.reachable ? primaryAddress(n) : "agent not answering"}</text>
                </g>
              );
            })}
          </svg>
        </Card>
        <Card title={node ? node.name : segment ? segmentLabel(segment) : device ? "Router" : "Details"}>
          {node ? <NodePanel node={node} /> : segment ? <SegmentPanel seg={segment} count={data.links.filter((l) => l.to === segment.id && l.from.startsWith("node:")).length} /> : device ? (
            <div className="space-y-2 text-sm">
              <p className="flex items-center gap-2"><RouterIcon className="h-4 w-4 text-cyan-300" /> {device.ip}</p>
              {device.mac && <p className="font-mono text-xs text-slate-400">{device.mac}</p>}
              <p className="text-slate-400">Found because your nodes use this address as their default gateway. We can see it but not configure it.</p>
            </div>
          ) : <p className="text-sm text-slate-400">Pick a node, subnet or router. Solid lines are physical links, dashed purple lines are extra VLAN connections.</p>}
        </Card>
      </div>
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
