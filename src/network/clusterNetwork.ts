import type { ClusterNetwork, PiNode } from "@/api/types";

// Mirrors pi-controller's models.ClusterNetwork validation so mistakes show up
// while typing. The controller checks again; it has the last word.

export const DEFAULT_POD_CIDR = "10.42.0.0/16";
export const DEFAULT_SERVICE_CIDR = "10.43.0.0/16";

export interface Cidr { base: number; bits: number; text: string }

export function parseIPv4(s: string): number | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s.trim());
  if (!m) return null;
  const parts = m.slice(1).map(Number);
  if (parts.some((p) => p > 255)) return null;
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

export const formatIPv4 = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join(".");

const maskOf = (bits: number) => (bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0);

export function parseCidr(s: string): Cidr | string {
  const m = /^(\d{1,3}(?:\.\d{1,3}){3})\/(\d{1,2})$/.exec(s.trim());
  const ip = m ? parseIPv4(m[1]) : null;
  if (!m || ip === null) return `${s} is not a network such as 10.42.0.0/16.`;
  const bits = Number(m[2]);
  if (bits < 8 || bits > 24) return `${s}: the size after the slash must be between 8 and 24.`;
  const base = (ip & maskOf(bits)) >>> 0;
  if (base !== ip) return `${s} has bits set past the mask. Did you mean ${formatIPv4(base)}/${bits}?`;
  return { base, bits, text: `${formatIPv4(base)}/${bits}` };
}

export const cidrContains = (c: Cidr, ip: number) => ((ip & maskOf(c.bits)) >>> 0) === c.base;
export const cidrsOverlap = (a: Cidr, b: Cidr) => cidrContains(a, b.base) || cidrContains(b, a.base);
/** Number of addresses a network holds. */
export const cidrSize = (c: Cidr) => 2 ** (32 - c.bits);

/** Pod networks give every node its own /24 slice. */
export const podNodeCapacity = (c: Cidr) => (c.bits <= 24 ? 2 ** (24 - c.bits) : 0);

export interface NetworkPreset {
  id: string;
  title: string;
  blurb: string;
  network: ClusterNetwork;
}

export const NETWORK_PRESETS: NetworkPreset[] = [
  { id: "default", title: "K3s defaults", blurb: "Flannel with pods on 10.42.0.0/16 and services on 10.43.0.0/16. Right for most home networks.", network: {} },
  { id: "wireguard", title: "Encrypted pod traffic", blurb: "Flannel with WireGuard, so traffic between nodes is encrypted. Good when nodes talk over Wi-Fi or a shared network.", network: { cni: "flannel", flannel_backend: "wireguard-native" } },
  { id: "other-range", title: "Different ranges", blurb: "Pick other pod and service ranges. Needed when 10.42.x.x or 10.43.x.x is already used by your LAN or a VPN.", network: { pod_cidr: "10.50.0.0/16", service_cidr: "10.51.0.0/16", cluster_dns: "10.51.0.10" } },
  { id: "byo-cni", title: "Bring your own CNI", blurb: "No built-in pod network. You install Cilium, Calico or similar yourself. Nodes stay NotReady until you do.", network: { cni: "none" } },
];

/** The problems with a network, keyed by field, each in plain words. Empty means fine. */
export function networkProblems(n: ClusterNetwork, nodes: PiNode[] = []): Record<string, string> {
  const out: Record<string, string> = {};
  const pod = n.pod_cidr ? parseCidr(n.pod_cidr) : null;
  const svc = n.service_cidr ? parseCidr(n.service_cidr) : null;
  if (typeof pod === "string") out.pod_cidr = pod;
  if (typeof svc === "string") out.service_cidr = svc;
  if (pod && svc && typeof pod !== "string" && typeof svc !== "string" && cidrsOverlap(pod, svc)) {
    out.service_cidr = `Pods (${pod.text}) and services (${svc.text}) overlap. They need separate ranges.`;
  }
  if (n.cluster_dns) {
    const ip = parseIPv4(n.cluster_dns);
    const effective = svc && typeof svc !== "string" ? svc : (parseCidr(DEFAULT_SERVICE_CIDR) as Cidr);
    if (ip === null) out.cluster_dns = `${n.cluster_dns} is not an IP address.`;
    else if (!cidrContains(effective, ip)) out.cluster_dns = `The DNS address must be inside the service range ${effective.text}.`;
  }
  if (n.flannel_backend && n.cni === "none") out.flannel_backend = "Flannel settings do not apply when you bring your own CNI.";
  for (const san of n.tls_sans ?? []) {
    if (!/^[A-Za-z0-9]([A-Za-z0-9.:-]{0,251}[A-Za-z0-9])?$/.test(san)) out.tls_sans = `"${san}" is not a valid name or address.`;
  }
  const hit = hostClashes(n, nodes);
  if (hit.length) out.nodes = hit.map((h) => `${h.node.name} (${h.node.ip_address}) is inside ${h.cidr}.`).join(" ") + " Pick other ranges so these nodes stay reachable.";
  return out;
}

/** Nodes whose own address sits inside the pod or service range. */
export function hostClashes(n: ClusterNetwork, nodes: PiNode[]) {
  const ranges = [n.pod_cidr || DEFAULT_POD_CIDR, n.service_cidr || DEFAULT_SERVICE_CIDR]
    .map(parseCidr)
    .filter((c): c is Cidr => typeof c !== "string");
  const clashes: { node: PiNode; cidr: string }[] = [];
  for (const node of nodes) {
    const ip = parseIPv4(node.ip_address);
    const c = ip === null ? undefined : ranges.find((r) => cidrContains(r, ip));
    if (c) clashes.push({ node, cidr: c.text });
  }
  return clashes;
}

/** Drops empty fields so the controller applies its defaults. */
export function cleanNetwork(n: ClusterNetwork): ClusterNetwork | undefined {
  const out: ClusterNetwork = {};
  if (n.pod_cidr?.trim()) out.pod_cidr = n.pod_cidr.trim();
  if (n.service_cidr?.trim()) out.service_cidr = n.service_cidr.trim();
  if (n.cluster_dns?.trim()) out.cluster_dns = n.cluster_dns.trim();
  if (n.cni === "none") out.cni = "none";
  else if (n.flannel_backend) out.flannel_backend = n.flannel_backend;
  const sans = (n.tls_sans ?? []).map((s) => s.trim()).filter(Boolean);
  if (sans.length) out.tls_sans = sans;
  return Object.keys(out).length ? out : undefined;
}
