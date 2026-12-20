import type { NetObject } from "@/api/types";

export interface KindInfo { label: string; group: boolean; w: number; h: number; colour: string; glyph: string }

export const KINDS: Record<string, KindInfo> = {
  router: { label: "Router", group: false, w: 150, h: 44, colour: "#22d3ee", glyph: "⬡" },
  switch: { label: "Switch", group: false, w: 150, h: 44, colour: "#22d3ee", glyph: "▤" },
  firewall: { label: "Firewall", group: false, w: 150, h: 44, colour: "#fb7185", glyph: "⛨" },
  vlan: { label: "VLAN", group: true, w: 300, h: 150, colour: "#a78bfa", glyph: "≋" },
  subnet: { label: "Subnet", group: true, w: 300, h: 150, colour: "#38bdf8", glyph: "◌" },
  lb: { label: "Load balancer", group: false, w: 170, h: 44, colour: "#fbbf24", glyph: "⇆" },
  sdn: { label: "Overlay", group: true, w: 320, h: 150, colour: "#e879f9", glyph: "✦" },
  service: { label: "Service", group: false, w: 160, h: 44, colour: "#34d399", glyph: "▣" },
};

export interface ToolItem { kind: string; type?: string; label: string; existingNodeId?: number }

export const TOOLBOX: { title: string; items: ToolItem[] }[] = [
  { title: "Network", items: [
    { kind: "router", label: "Router" }, { kind: "switch", label: "Switch (VLAN-aware)" },
    { kind: "vlan", label: "VLAN" }, { kind: "subnet", label: "Subnet" }, { kind: "firewall", label: "Firewall" },
  ] },
  { title: "Load balancers", items: [
    { kind: "lb", type: "metallb-l2", label: "L4 · MetalLB (L2)" }, { kind: "lb", type: "metallb-bgp", label: "L4 · MetalLB (BGP)" },
    { kind: "lb", type: "ingress", label: "L7 · Traefik / NGINX" }, { kind: "lb", type: "haproxy", label: "HAProxy node" },
    { kind: "lb", type: "kube-vip", label: "kube-vip" }, { kind: "lb", type: "keepalived", label: "Keepalived VIP" },
  ] },
  { title: "Overlay / SDN", items: [
    { kind: "sdn", type: "flannel-vxlan", label: "Flannel" }, { kind: "sdn", type: "calico", label: "Calico" },
    { kind: "sdn", type: "cilium", label: "Cilium" }, { kind: "sdn", type: "kube-ovn", label: "Kube-OVN" },
    { kind: "sdn", type: "antrea", label: "Antrea" }, { kind: "sdn", type: "wireguard-mesh", label: "WireGuard mesh" },
  ] },
];

/** Apps a user can place; the same names the node app endpoints use. */
export const SERVICE_CATALOG = [
  { app: "pihole", label: "Pi-hole", blurb: "Network-wide ad blocking and DNS" },
  { app: "mariadb", label: "MariaDB", blurb: "Database" },
  { app: "wordpress", label: "WordPress", blurb: "Web app that needs a database" },
];

export interface FieldDef { key: string; label: string; kind: "text" | "number" }

const FIELDS: Record<string, FieldDef[]> = {
  vlan: [{ key: "vlan_id", label: "VLAN id", kind: "number" }, { key: "cidr", label: "Address range", kind: "text" }, { key: "gateway", label: "Gateway", kind: "text" }],
  subnet: [{ key: "cidr", label: "Address range", kind: "text" }],
  lb: [{ key: "network", label: "Network", kind: "text" }, { key: "pool_start", label: "Pool start", kind: "text" }, { key: "pool_end", label: "Pool end", kind: "text" }],
  sdn: [{ key: "pod_cidr", label: "Pod range", kind: "text" }, { key: "service_cidr", label: "Service range", kind: "text" }],
  router: [{ key: "ip", label: "Address", kind: "text" }],
  switch: [{ key: "ports", label: "Ports", kind: "number" }],
};
export const fieldsFor = (kind: string): FieldDef[] => FIELDS[kind] ?? [];

export const isGroup = (kind: string) => KINDS[kind]?.group ?? false;

/** The smallest group (VLAN, subnet, overlay) whose box contains the point. */
export function hitGroup(objects: NetObject[], x: number, y: number, exclude?: number): NetObject | undefined {
  return objects
    .filter((o) => o.id !== exclude && isGroup(o.kind) && x >= o.x && x <= o.x + o.w && y >= o.y && y <= o.y + o.h)
    .sort((a, b) => a.w * a.h - b.w * b.h)[0];
}

export const proposedCount = (objects: NetObject[]) => objects.filter((o) => o.proposed).length;

/** A short line under an object's name. */
export function summary(o: NetObject): string {
  const c = o.config ?? {};
  const s = (k: string) => (c[k] === undefined || c[k] === "" ? "" : String(c[k]));
  switch (o.kind) {
    case "vlan": return [s("vlan_id") && `VLAN ${s("vlan_id")}`, s("cidr")].filter(Boolean).join(" · ");
    case "subnet": return s("cidr");
    case "lb": return [s("type"), s("pool_start") && `${s("pool_start")}–${s("pool_end").split(".").pop()}`].filter(Boolean).join(" · ");
    case "sdn": return [s("type"), s("pod_cidr")].filter(Boolean).join(" · ");
    case "router": return s("ip");
    case "service": return s("app");
    default: return "";
  }
}
