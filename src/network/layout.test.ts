import { describe, expect, it } from "vitest";
import type { NetworkMap } from "@/api/types";
import { layoutNetwork } from "./layout";

const node = (id: number, reachable = true) => ({ id, name: `n${id}`, ip_address: "10.0.0.1", status: "ready", reachable, interfaces: [] });

describe("layoutNetwork", () => {
  const map: NetworkMap = {
    nodes: [node(1), node(2), node(3, false)],
    segments: [
      { id: "10.20.0.0/24", kind: "vlan", cidr: "10.20.0.0/24", vlan_id: 20 },
      { id: "192.168.4.0/24", kind: "lan", cidr: "192.168.4.0/24", gateway: "192.168.4.1" },
    ],
    devices: [{ id: "gw-192.168.4.1", kind: "router", name: "Gateway", ip: "192.168.4.1" }],
    links: [
      { from: "node:1", to: "192.168.4.0/24", interface: "eth0" },
      { from: "node:2", to: "192.168.4.0/24", interface: "eth0" },
      { from: "node:2", to: "10.20.0.0/24", interface: "eth0.20", tagged: true },
      { from: "device:gw-192.168.4.1", to: "192.168.4.0/24" },
    ],
  };

  it("puts routers above segments and every node in a segment or the unplaced band", () => {
    const l = layoutNetwork(map);
    const router = l.devices["gw-192.168.4.1"];
    expect(router.y).toBeLessThan(l.segments["192.168.4.0/24"].y);
    expect(Object.keys(l.nodes).map(Number).sort()).toEqual([1, 2, 3]);
    expect(l.segments["__unplaced"]).toBeDefined();
    expect(l.nodes[3].y).toBeGreaterThan(l.segments["__unplaced"].y);
  });

  it("keeps a multi-homed node in its first segment and dashes the extra link", () => {
    const l = layoutNetwork(map);
    const lan = l.segments["192.168.4.0/24"];
    expect(l.nodes[2].y).toBeGreaterThanOrEqual(lan.y);
    expect(l.nodes[2].y).toBeLessThan(lan.y + lan.h);
    expect(l.lines.filter((x) => x.dashed)).toHaveLength(1);
    expect(l.lines.filter((x) => !x.dashed)).toHaveLength(1);
    expect(l.guests).toHaveLength(1);
    const vlan = l.segments["10.20.0.0/24"];
    expect(l.guests[0].box.y).toBeGreaterThan(vlan.y);
    expect(l.guests[0].box.y + l.guests[0].box.h).toBeLessThanOrEqual(vlan.y + vlan.h);
  });

  it("orders the gateway LAN before VLANs", () => {
    const l = layoutNetwork(map);
    expect(l.segments["192.168.4.0/24"].y).toBeLessThan(l.segments["10.20.0.0/24"].y);
  });

  it("does not overlap segment bands", () => {
    const l = layoutNetwork(map);
    const bands = Object.values(l.segments).sort((a, b) => a.y - b.y);
    for (let i = 1; i < bands.length; i++) expect(bands[i].y).toBeGreaterThanOrEqual(bands[i - 1].y + bands[i - 1].h);
    expect(l.height).toBeGreaterThan(bands[bands.length - 1].y);
  });

  it("wraps many devices into rows without overlapping", () => {
    const devices = Array.from({ length: 9 }, (_, i) => ({ id: `d${i}`, kind: "switch", name: `sw${i}`, ip: `10.0.0.${i + 2}` }));
    const l = layoutNetwork({ ...map, devices, links: map.links.filter((x) => !x.from.startsWith("device:")) });
    const boxes = devices.map((d) => l.devices[d.id]);
    expect(new Set(boxes.map((b) => b.y)).size).toBeGreaterThan(1);
    for (const a of boxes) for (const b of boxes) if (a !== b && a.y === b.y) expect(Math.abs(a.x - b.x)).toBeGreaterThanOrEqual(a.w);
    const lowest = Math.max(...boxes.map((b) => b.y + b.h));
    expect(l.segments["192.168.4.0/24"].y).toBeGreaterThan(lowest);
  });
});
