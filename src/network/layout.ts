import type { NetworkMap } from "@/api/types";

export const NODE_W = 150;
export const NODE_H = 56;
const DEV_W = 170;
const DEV_H = 50;
const GUEST_H = 30;
const PAD = 16;
const HEADER = 34;
const ROW_GAP = 18;
const SEG_GAP = 44;
const WIDTH = 960;

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export interface Box { x: number; y: number; w: number; h: number }
export interface Line { x1: number; y1: number; x2: number; y2: number; dashed: boolean; key: string }
export interface NetworkLayout {
  width: number;
  height: number;
  devices: Record<string, Box>;
  segments: Record<string, Box>;
  nodes: Record<number, Box>;
  /** Small chips inside a segment for nodes that sit mainly on another one. */
  guests: { key: string; nodeId: number; segmentId: string; label: string; box: Box }[];
  lines: Line[];
}

/**
 * Lays the map out in rows: routers on top, then one band per subnet/VLAN with
 * its nodes inside, then nodes that did not answer. A node on several segments
 * sits in its first one and gets dashed lines to the others.
 */
export function layoutNetwork(map: NetworkMap): NetworkLayout {
  const layout: NetworkLayout = { width: WIDTH, height: 0, devices: {}, segments: {}, nodes: {}, guests: [], lines: [] };

  // Routers, switches and access points across the top, wrapping into rows when there are many.
  let y = PAD;
  const perRow = Math.max(1, Math.floor((WIDTH - PAD * 2) / (DEV_W + PAD)));
  const rows = Math.ceil(map.devices.length / perRow);
  map.devices.forEach((d, i) => {
    const row = Math.floor(i / perRow);
    const inRow = Math.min(perRow, map.devices.length - row * perRow);
    const x = (WIDTH / (inRow + 1)) * ((i % perRow) + 1) - DEV_W / 2;
    layout.devices[d.id] = { x, y: y + row * (DEV_H + ROW_GAP), w: DEV_W, h: DEV_H };
  });
  if (rows) y += rows * DEV_H + (rows - 1) * ROW_GAP + SEG_GAP;

  // Which segment each node lives in: the first link, so the order is stable.
  const home = new Map<number, string>();
  for (const l of map.links) {
    if (!l.from.startsWith("node:")) continue;
    const id = Number(l.from.slice(5));
    if (!home.has(id)) home.set(id, l.to);
  }

  // Segments with a gateway first (the main LAN), then the rest, so VLANs sit below it.
  const segments = [...map.segments].sort((a, b) => Number(!!b.gateway) - Number(!!a.gateway) || a.id.localeCompare(b.id));
  const guestLinks = (segId: string) => map.links.filter((l) => l.to === segId && l.from.startsWith("node:") && home.get(Number(l.from.slice(5))) !== segId);

  const cols = Math.max(1, Math.floor((WIDTH - PAD * 2) / (NODE_W + PAD)));
  for (const seg of segments) {
    const members = map.nodes.filter((n) => home.get(n.id) === seg.id);
    const guests = guestLinks(seg.id);
    const rows = members.length ? Math.ceil(members.length / cols) : 0;
    const guestRows = Math.ceil(guests.length / cols);
    const h = HEADER + rows * (NODE_H + ROW_GAP) + guestRows * (GUEST_H + 8) + PAD - (rows ? ROW_GAP : 0);
    layout.segments[seg.id] = { x: PAD, y, w: WIDTH - PAD * 2, h };
    members.forEach((n, i) => {
      layout.nodes[n.id] = {
        x: PAD * 2 + (i % cols) * (NODE_W + PAD),
        y: y + HEADER + Math.floor(i / cols) * (NODE_H + ROW_GAP),
        w: NODE_W,
        h: NODE_H,
      };
    });
    const gy = y + HEADER + rows * (NODE_H + ROW_GAP);
    guests.forEach((l, i) => {
      const nodeId = Number(l.from.slice(5));
      const name = map.nodes.find((n) => n.id === nodeId)?.name ?? "";
      layout.guests.push({
        key: `${l.from}@${seg.id}`, nodeId, segmentId: seg.id, label: clip(`${name} · ${l.interface ?? ""}`, 24),
        box: { x: PAD * 2 + (i % cols) * (NODE_W + PAD), y: gy + Math.floor(i / cols) * (GUEST_H + 8), w: NODE_W, h: GUEST_H },
      });
    });
    y += h + SEG_GAP;
  }

  // Nodes with no segment (agent did not answer, or no usable address).
  const loose = map.nodes.filter((n) => !layout.nodes[n.id]);
  if (loose.length) {
    const rows = Math.ceil(loose.length / cols);
    const h = HEADER + rows * (NODE_H + ROW_GAP) + PAD - ROW_GAP;
    layout.segments["__unplaced"] = { x: PAD, y, w: WIDTH - PAD * 2, h };
    loose.forEach((n, i) => {
      layout.nodes[n.id] = {
        x: PAD * 2 + (i % cols) * (NODE_W + PAD),
        y: y + HEADER + Math.floor(i / cols) * (NODE_H + ROW_GAP),
        w: NODE_W,
        h: NODE_H,
      };
    });
    y += h + SEG_GAP;
  }
  layout.height = y - SEG_GAP + PAD;

  // Lines. Devices attach to the top of their segment; extra node links are dashed.
  for (const l of map.links) {
    const seg = layout.segments[l.to];
    if (!seg) continue;
    if (l.from.startsWith("device:")) {
      const dev = layout.devices[l.from.slice(7)];
      if (!dev) continue;
      layout.lines.push({ key: `${l.from}>${l.to}`, x1: dev.x + dev.w / 2, y1: dev.y + dev.h, x2: dev.x + dev.w / 2, y2: seg.y, dashed: false });
    } else {
      const id = Number(l.from.slice(5));
      const node = layout.nodes[id];
      const chip = layout.guests.find((g) => g.key === `${l.from}@${l.to}`);
      if (!node || !chip) continue;
      const below = chip.box.y > node.y;
      layout.lines.push({
        key: `${l.from}>${l.to}>${l.interface ?? ""}`, dashed: true,
        x1: node.x + node.w / 2, y1: below ? node.y + node.h : node.y,
        x2: chip.box.x + chip.box.w / 2, y2: below ? chip.box.y : chip.box.y + chip.box.h,
      });
    }
  }
  return layout;
}
