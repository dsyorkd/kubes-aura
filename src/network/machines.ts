import type { NetGuest, NetHypervisor, NetworkMap } from "@/api/types";
import type { Box, Line } from "./layout";

const PAD = 16;
const HEADER = 34;
const CHIP_H = 44;
const CHIP_W = 176;
const GAP = 12;
const MAX_GUESTS = 40;

export interface MachineChip { key: string; label: string; sub: string; box: Box; guest?: NetGuest; running: boolean; more?: boolean }
export interface MachineBand { host: NetHypervisor; box: Box; title: string; chips: MachineChip[] }
export interface MachineLayout { bands: MachineBand[]; height: number }

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export const hostTitle = (h: NetHypervisor) => `${h.name} · Proxmox${h.status && h.status !== "online" ? ` · ${h.status}` : ""}`;

/** The line under a guest's name: its number, whether it runs, and where it plugs in. */
export function guestSub(g: NetGuest): string {
  const where = [...new Set(g.nics.map((n) => (n.vlan ? `${n.bridge ?? "?"}·${n.vlan}` : n.bridge)).filter(Boolean))].slice(0, 2).join(", ");
  return [`${g.kind === "ct" ? "CT" : "VM"} ${g.vmid}`, g.status, where].filter(Boolean).join(" · ");
}

/**
 * Stacks one band per Proxmox host below `top`, with a chip for each virtual machine and container. Templates are
 * not machines on the network, so they are left out. Pure, so it is tested without a browser.
 */
export function layoutMachines(map: NetworkMap, top: number, width: number): MachineLayout {
  const out: MachineBand[] = [];
  const cols = Math.max(1, Math.floor((width - PAD * 2 - PAD) / (CHIP_W + GAP)));
  let y = top;
  for (const host of map.hypervisors ?? []) {
    const guests = host.guests.filter((g) => !g.template);
    const shown = guests.slice(0, MAX_GUESTS);
    const chips: MachineChip[] = shown.map((g, i) => ({
      key: `g:${host.id}:${g.vmid}`, label: clip(g.name || `${g.kind} ${g.vmid}`, 20), sub: clip(guestSub(g), 28), guest: g, running: g.status === "running",
      box: { x: PAD * 2 + (i % cols) * (CHIP_W + GAP), y: y + HEADER + Math.floor(i / cols) * (CHIP_H + GAP), w: CHIP_W, h: CHIP_H },
    }));
    if (guests.length > shown.length) {
      const i = chips.length;
      chips.push({ key: `m:${host.id}`, label: `+${guests.length - shown.length} more`, sub: "open Proxmox", running: true, more: true,
        box: { x: PAD * 2 + (i % cols) * (CHIP_W + GAP), y: y + HEADER + Math.floor(i / cols) * (CHIP_H + GAP), w: CHIP_W, h: CHIP_H } });
    }
    const rows = Math.ceil(chips.length / cols);
    const h = HEADER + Math.max(rows, 1) * (CHIP_H + GAP) + PAD - GAP;
    out.push({ host, title: hostTitle(host), box: { x: PAD, y, w: width - PAD * 2, h }, chips });
    y += h + 28;
  }
  return { bands: out, height: out.length ? y - 28 : top };
}

/**
 * Lines for what is picked: a host to the node it is, a guest to the node it is and to the subnets its cards sit on.
 * Only the picked thing draws lines, so a big cluster of machines stays readable.
 */
export function machineLines(band: MachineBand, pickedGuest: number | undefined, nodes: Record<number, Box>, segments: Record<string, Box>): Line[] {
  const lines: Line[] = [];
  const top = (b: Box) => ({ x: b.x + b.w / 2, y: b.y });
  const bottom = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h });
  const toNode = (key: string, from: Box, id: number | undefined) => {
    const nb = id === undefined ? undefined : nodes[id];
    if (nb) lines.push({ key, x1: top(from).x, y1: top(from).y, x2: bottom(nb).x, y2: bottom(nb).y, dashed: true });
  };
  if (pickedGuest === undefined) {
    toNode(`${band.host.id}>node`, { x: band.box.x + band.box.w / 2 - 1, y: band.box.y, w: 2, h: 0 }, band.host.node_id);
    for (const c of band.chips) if (c.guest) toNode(`${c.key}>node`, c.box, c.guest.node_id);
    return lines;
  }
  const chip = band.chips.find((c) => c.guest?.vmid === pickedGuest);
  if (!chip?.guest) return lines;
  toNode(`${chip.key}>node`, chip.box, chip.guest.node_id);
  for (const nic of chip.guest.nics) {
    const sb = nic.segment ? segments[nic.segment] : undefined;
    if (sb) lines.push({ key: `${chip.key}>${nic.name}`, x1: top(chip.box).x, y1: top(chip.box).y, x2: sb.x + sb.w / 2, y2: sb.y + sb.h, dashed: false });
  }
  return lines;
}

/** The Proxmox guest a fleet node is, for the node's panel. */
export function guestForNode(map: NetworkMap, nodeId: number): { host: NetHypervisor; guest: NetGuest } | undefined {
  for (const host of map.hypervisors ?? []) {
    const guest = host.guests.find((g) => g.node_id === nodeId && !g.template);
    if (guest) return { host, guest };
  }
  return undefined;
}

/** The Proxmox host a fleet node is, if it is one. */
export const hostForNode = (map: NetworkMap, nodeId: number) => (map.hypervisors ?? []).find((h) => h.node_id === nodeId);

export const MATCH_TEXT: Record<string, string> = {
  mac: "the same network card address",
  ip: "the same IP address",
  name: "the same name",
};

export function formatMemory(bytes?: number): string {
  if (!bytes) return "";
  const g = bytes / 1024 ** 3;
  return g >= 1 ? `${Number.isInteger(g) ? g : g.toFixed(1)} GiB` : `${Math.round(bytes / 1024 ** 2)} MiB`;
}
