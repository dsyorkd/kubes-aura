import { Link } from "react-router-dom";
import type { NetDevice, NetNode, NetSegment } from "@/api/types";
import { StatusBadge } from "@/components/ui";

const LEARN: Record<string, string> = {
  lan: "A subnet is a group of addresses that can talk to each other directly. Nodes on the same subnet don't need a router between them.",
  vlan: "A VLAN splits one physical switch into separate virtual networks. Nodes on different VLANs can't see each other unless a router connects them.",
};

export function segmentLabel(s: NetSegment) {
  const base = s.kind === "vlan" ? `VLAN ${s.vlan_id} · ${s.cidr}` : `LAN · ${s.cidr}`;
  return s.name ? `${s.name} · ${base}` : base;
}

export function primaryAddress(n: NetNode) {
  for (const i of n.interfaces ?? []) if (i.up && i.kind !== "virtual" && i.kind !== "tunnel") for (const a of i.addresses ?? []) if (a.includes(".")) return a.split("/")[0];
  return n.ip_address;
}

export function NodePanel({ node }: { node: NetNode }) {
  return (
    <div className="space-y-3 text-sm">
      <div className="flex items-center justify-between"><StatusBadge status={node.status} /><Link className="text-cyan-300 hover:underline" to={`/nodes/${node.id}`}>Open node</Link></div>
      {node.gateway && <p className="text-slate-400">Gateway <span className="text-slate-100">{node.gateway}</span></p>}
      {node.dns_servers && node.dns_servers.length > 0 && <p className="text-slate-400">DNS <span className="text-slate-100">{node.dns_servers.join(", ")}</span></p>}
      {(node.interfaces ?? []).length === 0 && <p className="text-slate-400">This node's agent isn't answering, so its interfaces are unknown.</p>}
      {(node.interfaces ?? []).map((i) => (
        <div key={i.name} className="rounded-lg border border-slate-700/60 p-2">
          <div className="flex items-center justify-between"><span className="font-mono text-slate-100">{i.name}</span><span className="text-xs text-slate-400">{i.kind}{i.vlan_id ? ` ${i.vlan_id}` : ""} · {i.up ? "up" : "down"}</span></div>
          {(i.addresses ?? []).filter((a) => a.includes(".")).map((a) => <div key={a} className="font-mono text-xs text-slate-300">{a}</div>)}
          <div className="text-xs text-slate-500">{[i.speed_mbps ? `${i.speed_mbps} Mbps` : "", `MTU ${i.mtu}`].filter(Boolean).join(" · ")}</div>
        </div>
      ))}
    </div>
  );
}

export function SegmentPanel({ seg, count }: { seg: NetSegment; count: number }) {
  return (
    <div className="space-y-2 text-sm">
      <p className="text-slate-400">{count} node{count === 1 ? "" : "s"} attached{seg.gateway ? <> · gateway <span className="text-slate-100">{seg.gateway}</span></> : null}</p>
      <div className="rounded-lg border border-slate-700/60 bg-slate-950/60 p-3 text-slate-300"><b className="text-cyan-300">Learn: {seg.kind === "vlan" ? "what is a VLAN?" : "what is a subnet?"}</b><br />{LEARN[seg.kind]}</div>
    </div>
  );
}

const DEVICE_LABEL: Record<string, string> = { router: "Router", switch: "Switch", ap: "Access point" };

export function deviceTitle(d: NetDevice) {
  return d.source && d.name ? d.name : DEVICE_LABEL[d.kind] ?? "Device";
}

export function DevicePanel({ device }: { device: NetDevice }) {
  return (
    <div className="space-y-2 text-sm">
      <p className="text-slate-400">{DEVICE_LABEL[device.kind] ?? "Device"}{device.model ? ` · ${device.model}` : ""}{device.state ? ` · ${device.state.toLowerCase()}` : ""}</p>
      {device.ip && <p>{device.ip}</p>}
      {device.mac && <p className="font-mono text-xs text-slate-400">{device.mac}</p>}
      <p className="text-slate-400">
        {device.source === "unifi"
          ? "Read from your UniFi console. Pi Controller only reads it for now and changes nothing there."
          : "Found because your nodes use this address as their default gateway. We can see it but not configure it."}
      </p>
    </div>
  );
}
