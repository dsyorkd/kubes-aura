import type { NetCluster, NetNode, NetOverlay, NetworkMap } from "@/api/types";
import type { Box, Line } from "./layout";

const PAD = 16;
const HEADER = 34;
const CHIP_H = 44;
const NODE_W = 150;
const SVC_W = 210;
const GAP = 12;
const MAX_EXPOSED = 12;

export interface ClusterChip { key: string; label: string; sub: string; box: Box; nodeId?: number; ready?: boolean; kind: "node" | "service" | "ingress" | "more" }
export interface ClusterBand { cluster: NetCluster; box: Box; title: string; chips: ClusterChip[] }
export interface VirtualLayout { clusters: ClusterBand[]; height: number }

export const OVERLAY_COLOURS = ["#2dd4bf", "#f472b6", "#fbbf24", "#60a5fa", "#a3e635", "#fb923c"];
export const overlayColour = (o: NetOverlay, all: NetOverlay[]) => OVERLAY_COLOURS[Math.max(0, all.findIndex((x) => x.id === o.id)) % OVERLAY_COLOURS.length];

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function clusterTitle(c: NetCluster) {
  const cni = c.cni === "none" ? "your own CNI" : c.flannel_backend ? `${c.cni} ${c.flannel_backend}` : c.cni;
  return `${c.name} · ${cni}`;
}

/**
 * Stacks one band per cluster below `top`: a chip for each node with its pod range, then what the
 * cluster exposes (load balancers, node ports, ingresses). Pure, so it is tested without a browser.
 */
export function layoutVirtual(map: NetworkMap, top: number, width: number): VirtualLayout {
  const clusters = map.clusters ?? [];
  const out: ClusterBand[] = [];
  let y = top;
  const cols = Math.max(1, Math.floor((width - PAD * 2) / (NODE_W + GAP)));
  const svcCols = Math.max(1, Math.floor((width - PAD * 2) / (SVC_W + GAP)));
  for (const c of clusters) {
    const chips: ClusterChip[] = [];
    const nodeRows = Math.ceil(c.nodes.length / cols);
    c.nodes.forEach((n, i) => {
      chips.push({
        key: `n:${c.id}:${n.name}`, kind: "node", label: clip(n.name, 18), nodeId: n.node_id, ready: n.ready,
        sub: [n.pod_cidrs[0] ?? (c.reachable ? "no pod range" : "not reporting"), n.pods !== undefined && c.reachable ? `${n.pods} pod${n.pods === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · "),
        box: { x: PAD * 2 + (i % cols) * (NODE_W + GAP), y: y + HEADER + Math.floor(i / cols) * (CHIP_H + GAP), w: NODE_W, h: CHIP_H },
      });
    });
    const items: Omit<ClusterChip, "box">[] = [];
    for (const s of c.exposed.slice(0, MAX_EXPOSED)) {
      const addr = s.external_ips[0] ?? s.cluster_ip;
      items.push({ key: `s:${c.id}:${s.namespace}/${s.name}`, kind: "service", label: clip(`${s.namespace}/${s.name}`, 26), sub: `${s.type === "LoadBalancer" ? "LB" : s.type} · ${addr}${s.ports[0] ? ` · ${s.ports[0]}` : ""}` });
    }
    for (const g of c.ingresses) {
      if (items.length >= MAX_EXPOSED) break;
      items.push({ key: `i:${c.id}:${g.namespace}/${g.name}`, kind: "ingress", label: clip(`${g.namespace}/${g.name}`, 26), sub: `Ingress · ${g.hosts[0] ?? g.addresses[0] ?? "any host"}` });
    }
    const hidden = c.exposed.length + c.ingresses.length - items.length;
    if (hidden > 0) items.push({ key: `m:${c.id}`, kind: "more", label: `+${hidden} more`, sub: "open the cluster" });
    const svcTop = y + HEADER + nodeRows * (CHIP_H + GAP) + (items.length ? 6 : 0);
    items.forEach((it, i) => {
      chips.push({ ...it, box: { x: PAD * 2 + (i % svcCols) * (SVC_W + GAP), y: svcTop + Math.floor(i / svcCols) * (CHIP_H + GAP), w: SVC_W, h: CHIP_H } });
    });
    const svcRows = Math.ceil(items.length / svcCols);
    const h = HEADER + nodeRows * (CHIP_H + GAP) + (items.length ? 6 + svcRows * (CHIP_H + GAP) : 0) + PAD - GAP;
    out.push({ cluster: c, title: clusterTitle(c), box: { x: PAD, y, w: width - PAD * 2, h }, chips });
    y += h + 28;
  }
  return { clusters: out, height: out.length ? y - 28 : top };
}

/** Lines joining an overlay's members: a mesh for a few nodes, a star beyond six so it stays readable. */
export function overlayLines(o: NetOverlay, nodes: Record<number, Box>): Line[] {
  const pts = o.members.map((m) => ({ id: m.node_id, b: nodes[m.node_id] })).filter((p) => p.b);
  const lines: Line[] = [];
  const c = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
  const pair = (a: (typeof pts)[number], b: (typeof pts)[number]) => {
    const p = c(a.b), q = c(b.b);
    lines.push({ key: `${o.id}:${a.id}-${b.id}`, x1: p.x, y1: p.y, x2: q.x, y2: q.y, dashed: true });
  };
  if (pts.length <= 6) {
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) pair(pts[i], pts[j]);
  } else {
    for (let i = 1; i < pts.length; i++) pair(pts[0], pts[i]);
  }
  return lines;
}

/** Lines from a cluster's node chips up to the nodes they run on. */
export function clusterLines(band: ClusterBand, nodes: Record<number, Box>): Line[] {
  const lines: Line[] = [];
  for (const chip of band.chips) {
    if (chip.kind !== "node" || chip.nodeId === undefined) continue;
    const nb = nodes[chip.nodeId];
    if (!nb) continue;
    lines.push({ key: `${chip.key}>node`, x1: chip.box.x + chip.box.w / 2, y1: chip.box.y, x2: nb.x + nb.w / 2, y2: nb.y + nb.h, dashed: true });
  }
  return lines;
}

/** Which clusters and overlays a node takes part in, for its details panel. */
export function virtualMembership(map: NetworkMap, nodeId: number) {
  return {
    clusters: (map.clusters ?? []).filter((c) => c.nodes.some((n) => n.node_id === nodeId)),
    overlays: (map.overlays ?? []).filter((o) => o.members.some((m) => m.node_id === nodeId)),
  };
}

export interface HostNetwork { name: string; label: string; cidr: string }

const HOST_RULES: [RegExp, string][] = [
  [/^docker0$|^br-[0-9a-f]{6,}$/, "Docker containers"],
  [/^virbr/, "libvirt virtual machines"],
  [/^lxdbr|^lxcbr/, "LXD containers"],
  [/^podman/, "Podman containers"],
];

/**
 * Networks a node hosts for its own containers and virtual machines: Docker, libvirt, LXD and Podman
 * bridges that have an address. Pod networks belong to the cluster layer, so CNI devices are left out.
 * Read from the interfaces the node already reports; nothing extra is collected.
 */
export function hostNetworks(node: NetNode): HostNetwork[] {
  const out: HostNetwork[] = [];
  for (const i of node.interfaces ?? []) {
    const rule = HOST_RULES.find(([re]) => re.test(i.name));
    const cidr = (i.addresses ?? []).find((a) => a.includes(".") && !a.startsWith("169.254."));
    if (rule && i.up && cidr) out.push({ name: i.name, label: rule[1], cidr });
  }
  return out;
}
