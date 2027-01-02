import { Link } from "react-router-dom";
import type { NetCluster, NetDevice, NetGuest, NetHypervisor, NetNode, NetOverlay, NetSegment } from "@/api/types";
import { StatusBadge } from "@/components/ui";
import { StatCard } from "@/components/display";
import ClusterChanges from "./ClusterChanges";
import { formatMemory, MATCH_TEXT } from "./machines";
import type { HostNetwork } from "./virtual";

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

const OVERLAY_LEARN: Record<NetOverlay["kind"], string> = {
  vxlan: "VXLAN wraps pod traffic in ordinary UDP packets so nodes on different subnets can carry one pod network. It is what Flannel and Calico use by default.",
  ipip: "IP-in-IP wraps one IP packet inside another to carry pod traffic between nodes. It is lighter than VXLAN but needs the nodes to be allowed to send protocol 4.",
  wireguard: "WireGuard is an encrypted tunnel between nodes. Every node holds the others' public keys, so only members can join.",
  vpn: "A mesh VPN gives every member a private address that works from anywhere, through NATs and across sites.",
};

export function OverlayPanel({ overlay, nodeName }: { overlay: NetOverlay; nodeName: (id: number) => string }) {
  return (
    <div className="space-y-2 text-sm">
      <p className="text-slate-400">{overlay.members.length} node{overlay.members.length === 1 ? "" : "s"} · {overlay.kind}</p>
      {overlay.members.map((m) => (
        <div key={`${m.node_id}:${m.interface}`} className="flex justify-between gap-3 rounded-lg border border-slate-700/60 p-2">
          <span className="text-slate-100">{nodeName(m.node_id)}</span>
          <span className="font-mono text-xs text-slate-400">{m.interface}{m.address ? ` · ${m.address}` : ""}</span>
        </div>
      ))}
      <div className="rounded-lg border border-slate-700/60 bg-slate-950/60 p-3 text-slate-300"><b className="text-cyan-300">Learn: what is this tunnel?</b><br />{OVERLAY_LEARN[overlay.kind]}</div>
    </div>
  );
}

export function ClusterPanel({ cluster, canChange = false }: { cluster: NetCluster; canChange?: boolean }) {
  return (
    <div className="space-y-3 text-sm">
      <div className="flex items-center justify-between"><StatusBadge status={cluster.status} /><Link className="text-cyan-300 hover:underline" to={`/clusters/${cluster.id}`}>Open cluster</Link></div>
      {cluster.error && <p role="alert" className="text-amber-300">{cluster.error}</p>}
      <p className="flex justify-between gap-3"><span className="text-slate-400">Network plugin</span><span className="text-slate-100">{cluster.cni === "none" ? "your own" : cluster.cni}{cluster.flannel_backend ? ` (${cluster.flannel_backend})` : ""}</span></p>
      {cluster.pod_cidr && <p className="flex justify-between gap-3"><span className="text-slate-400">Pod range</span><span className="font-mono text-xs text-slate-100">{cluster.pod_cidr}</span></p>}
      {cluster.service_cidr && <p className="flex justify-between gap-3"><span className="text-slate-400">Service range</span><span className="font-mono text-xs text-slate-100">{cluster.service_cidr}</span></p>}
      <div className="grid grid-cols-2 gap-2">
        <StatCard label="Nodes" value={cluster.nodes.length} tone="info" />
        {cluster.reachable && <StatCard label="Pods" value={cluster.nodes.reduce((n, x) => n + (x.pods ?? 0), 0)} tone="info" />}
        <StatCard label="Services" value={cluster.service_count} tone="info" />
        <StatCard label="Ingresses" value={cluster.ingresses.length} tone="info" />
        <StatCard label="Policies" value={cluster.policy_count} tone={cluster.policy_count ? "ok" : "muted"} hint={cluster.policy_count ? undefined : "open to all"} />
      </div>
      {(cluster.policies ?? []).length > 0 && (
        <div className="rounded-lg border border-slate-700/60 p-2 text-xs text-slate-300">
          <div className="text-sm text-slate-100">Network policies</div>
          {(cluster.denies_by_default ?? []).length > 0 && <div className="text-emerald-300">{`Deny by default in ${(cluster.denies_by_default ?? []).join(", ")}`}</div>}
          {(cluster.policies ?? []).map((p) => (
            <div key={`${p.namespace}/${p.name}`}>{`${p.namespace}/${p.name} · ${[p.ingress && "in", p.egress && "out"].filter(Boolean).join(" + ")} · ${p.deny_all ? "blocks all" : p.all_pods ? "all pods" : "some pods"}`}</div>
          ))}
          {cluster.policy_count > (cluster.policies ?? []).length && <div className="text-slate-500">and {cluster.policy_count - (cluster.policies ?? []).length} more</div>}
        </div>
      )}
      {cluster.exposed.map((x) => (
        <div key={`${x.namespace}/${x.name}`} className="rounded-lg border border-slate-700/60 p-2">
          <div className="text-slate-100">{x.namespace}/{x.name}</div>
          <div className="font-mono text-xs text-slate-400">{x.type} · {(x.external_ips[0] ?? x.cluster_ip)}{x.ports.length ? ` · ${x.ports.join(", ")}` : ""}</div>
        </div>
      ))}
      {cluster.ingresses.map((g) => (
        <div key={`${g.namespace}/${g.name}`} className="rounded-lg border border-slate-700/60 p-2">
          <div className="text-slate-100">Ingress {g.namespace}/{g.name}</div>
          <div className="text-xs text-slate-400">{g.hosts.join(", ") || "any host"}{g.services.length ? ` → ${g.services.join(", ")}` : ""}</div>
        </div>
      ))}
      {canChange && <ClusterChanges clusterId={cluster.id} reachable={cluster.reachable} />}
      <div className="rounded-lg border border-slate-700/60 bg-slate-950/60 p-3 text-slate-300"><b className="text-cyan-300">Learn: pods, services and ingress</b><br />Pods get addresses from the pod range and only talk across nodes through the network plugin. A service is a stable address in front of pods. A load balancer or node port makes it reachable from your LAN, and an ingress routes web requests by host name.</div>
    </div>
  );
}

/** Which clusters and tunnels a node takes part in, shown under its interfaces. */
export function NodeVirtual({ clusters, overlays, hosted = [], machine, runs }: { clusters: NetCluster[]; overlays: NetOverlay[]; hosted?: HostNetwork[]; machine?: { host: NetHypervisor; guest: NetGuest }; runs?: NetHypervisor }) {
  if (!clusters.length && !overlays.length && !hosted.length && !machine && !runs) return null;
  return (
    <div className="space-y-1 rounded-lg border border-slate-700/60 p-2 text-xs text-slate-300">
      {machine && <div>{`${machine.guest.kind === "ct" ? "Container" : "Virtual machine"} ${machine.guest.vmid} on Proxmox host `}<b className="text-slate-100">{machine.host.name}</b></div>}
      {runs && <div>{`Proxmox host with ${runs.guests.filter((g) => !g.template).length} virtual machines and containers`}</div>}
      {clusters.map((c) => <div key={c.id}>Cluster <b className="text-slate-100">{c.name}</b> · {c.cni}</div>)}
      {overlays.map((o) => <div key={o.id}>Tunnel <b className="text-slate-100">{o.label}</b></div>)}
      {hosted.map((h) => <div key={h.name}>{h.label}: <b className="text-slate-100">{h.name}</b> <span className="font-mono">{h.cidr}</span></div>)}
    </div>
  );
}

const BRIDGE_LEARN = "A bridge is a virtual switch inside the Proxmox host. Each virtual machine's network card plugs into one, and the bridge's own port to the real network decides which LAN they are on. A VLAN tag on a card puts that machine on a VLAN without any extra cable.";

export function HypervisorPanel({ host, segmentName }: { host: NetHypervisor; segmentName: (id: string) => string }) {
  const guests = host.guests.filter((g) => !g.template);
  const running = guests.filter((g) => g.status === "running").length;
  return (
    <div className="space-y-3 text-sm">
      <div className="flex items-center justify-between">
        <StatusBadge status={host.status} />
        {host.node_id !== undefined && <Link className="text-cyan-300 hover:underline" to={`/nodes/${host.node_id}`}>This host is a node</Link>}
      </div>
      {host.ip && <p className="flex justify-between gap-3"><span className="text-slate-400">Address</span><span className="font-mono text-xs text-slate-100">{host.ip}</span></p>}
      <div className="grid grid-cols-2 gap-2">
        <StatCard label="Running" value={running} tone={running ? "ok" : "muted"} hint={`of ${guests.length}`} />
        <StatCard label="Machines" value={guests.filter((g) => g.kind === "vm").length} tone="info" />
        <StatCard label="Containers" value={guests.filter((g) => g.kind === "ct").length} tone="info" />
        <StatCard label="Bridges" value={host.bridges.length} tone="info" />
      </div>
      {host.bridges.length === 0 && <p className="text-slate-400">The host's bridges haven't been read yet.</p>}
      {host.bridges.map((b) => (
        <div key={b.name} className="rounded-lg border border-slate-700/60 p-2">
          <div className="flex items-center justify-between"><span className="font-mono text-slate-100">{b.name}</span><span className="text-xs text-slate-400">{b.type}{b.vlan_aware ? " · VLAN aware" : ""}{b.vlan_id ? ` · VLAN ${b.vlan_id}` : ""}</span></div>
          {b.cidr && <div className="font-mono text-xs text-slate-300">{b.cidr}</div>}
          <div className="text-xs text-slate-500">{[b.ports.length ? `ports ${b.ports.join(", ")}` : "no port: internal only", b.segment && segmentName(b.segment)].filter(Boolean).join(" · ")}</div>
        </div>
      ))}
      <div className="rounded-lg border border-slate-700/60 bg-slate-950/60 p-3 text-slate-300"><b className="text-cyan-300">Learn: what is a bridge?</b><br />{BRIDGE_LEARN}</div>
    </div>
  );
}

export function GuestPanel({ host, guest, segmentName, nodeName }: { host: NetHypervisor; guest: NetGuest; segmentName: (id: string) => string; nodeName: (id: number) => string }) {
  return (
    <div className="space-y-3 text-sm">
      <div className="flex items-center justify-between"><StatusBadge status={guest.status} /><span className="text-xs text-slate-400">{guest.kind === "ct" ? "Container" : "Virtual machine"} {guest.vmid} on {host.name}</span></div>
      {(guest.cpus || guest.memory_bytes) && <p className="text-slate-400">{[guest.cpus ? `${guest.cpus} CPU${guest.cpus === 1 ? "" : "s"}` : "", formatMemory(guest.memory_bytes)].filter(Boolean).join(" · ")}</p>}
      {guest.node_id !== undefined && (
        <p className="text-slate-300">This is the node <Link className="text-cyan-300 hover:underline" to={`/nodes/${guest.node_id}`}>{nodeName(guest.node_id)}</Link>{guest.match ? `, matched by ${MATCH_TEXT[guest.match] ?? guest.match}` : ""}.</p>
      )}
      {!guest.nics_known && <p className="text-slate-400">Its network cards haven't been read yet.</p>}
      {guest.nics_known && guest.nics.length === 0 && <p className="text-slate-400">No network card is configured.</p>}
      {guest.nics.map((n) => (
        <div key={n.name} className="rounded-lg border border-slate-700/60 p-2">
          <div className="flex items-center justify-between"><span className="font-mono text-slate-100">{n.name}</span><span className="text-xs text-slate-400">{n.model ?? "card"}</span></div>
          <div className="text-xs text-slate-300">{[n.bridge && `bridge ${n.bridge}`, n.vlan ? `VLAN ${n.vlan}` : "untagged", n.ip].filter(Boolean).join(" · ")}</div>
          {n.mac && <div className="font-mono text-xs text-slate-500">{n.mac}</div>}
          {n.segment && <div className="text-xs text-slate-500">on {segmentName(n.segment)}</div>}
        </div>
      ))}
      <div className="rounded-lg border border-slate-700/60 bg-slate-950/60 p-3 text-slate-300"><b className="text-cyan-300">Learn: where does a virtual machine plug in?</b><br />Each card is plugged into a bridge on the host. Untagged traffic joins the bridge's own network; a VLAN tag sends it onto that VLAN. A machine's address is only known when it is a node of your fleet or a container with a fixed address.</div>
    </div>
  );
}
