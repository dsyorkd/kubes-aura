import { describe, expect, it } from "vitest";
import type { NetGuest, NetHypervisor, NetworkMap } from "@/api/types";
import { formatMemory, guestForNode, guestSub, hostForNode, layoutMachines, machineLines } from "./machines";

const guest = (over: Partial<NetGuest> = {}): NetGuest => ({ vmid: 100, name: "k3s-01", kind: "vm", status: "running", nics_known: true, nics: [{ name: "net0", bridge: "vmbr0", vlan: 20, segment: "10.20.0.0/24" }], ...over });
const host = (over: Partial<NetHypervisor> = {}): NetHypervisor => ({ id: "pve:pve-beast", kind: "proxmox", name: "pve-beast", status: "online", ip: "192.168.4.20", node_id: 4, bridges: [], guests: [guest()], ...over });
const map = (hypervisors?: NetHypervisor[]): NetworkMap => ({ nodes: [], segments: [], devices: [], links: [], hypervisors });

describe("layoutMachines", () => {
  it("is empty for a controller without Proxmox", () => {
    expect(layoutMachines(map(), 300, 960)).toEqual({ bands: [], height: 300 });
  });
  it("draws one chip per machine below the given top and leaves templates out", () => {
    const l = layoutMachines(map([host({ guests: [guest(), guest({ vmid: 9000, name: "tmpl", template: true }), guest({ vmid: 101, name: "pihole", kind: "ct", status: "stopped" })] })]), 300, 960);
    const band = l.bands[0];
    expect(band.box.y).toBe(300);
    expect(band.chips.map((c) => c.guest?.vmid)).toEqual([100, 101]);
    expect(band.chips[1].running).toBe(false);
    expect(l.height).toBe(band.box.y + band.box.h);
    for (const c of band.chips) expect(c.box.y).toBeGreaterThan(band.box.y);
  });
  it("caps what it draws and says how many are left", () => {
    const many = Array.from({ length: 45 }, (_, i) => guest({ vmid: 200 + i, name: `vm${i}` }));
    const band = layoutMachines(map([host({ guests: many })]), 0, 960).bands[0];
    expect(band.chips).toHaveLength(41);
    expect(band.chips.at(-1)).toMatchObject({ more: true, label: "+5 more" });
  });
  it("stacks hosts without overlap and keeps an empty host visible", () => {
    const l = layoutMachines(map([host({ guests: [] }), host({ id: "pve:b", name: "b" })]), 0, 960);
    expect(l.bands[0].box.h).toBeGreaterThan(0);
    expect(l.bands[1].box.y).toBeGreaterThanOrEqual(l.bands[0].box.y + l.bands[0].box.h);
  });
});

describe("guestSub", () => {
  it("names the machine, its state and where its cards plug in", () => {
    expect(guestSub(guest())).toBe("VM 100 · running · vmbr0·20");
    expect(guestSub(guest({ kind: "ct", vmid: 7, status: "stopped", nics: [{ name: "net0", bridge: "vmbr0" }, { name: "net1", bridge: "vmbr0" }] }))).toBe("CT 7 · stopped · vmbr0");
  });
});

describe("machineLines", () => {
  const nodes = { 4: { x: 10, y: 10, w: 100, h: 50 }, 2: { x: 200, y: 10, w: 100, h: 50 } };
  const segments = { "10.20.0.0/24": { x: 0, y: 0, w: 900, h: 90 } };
  it("joins a picked host to the node it is and its machines to theirs", () => {
    const band = layoutMachines(map([host({ guests: [guest({ node_id: 2 }), guest({ vmid: 101 })] })]), 300, 960).bands[0];
    const lines = machineLines(band, undefined, nodes, segments);
    expect(lines.map((l) => l.key)).toEqual(["pve:pve-beast>node", "g:pve:pve-beast:100>node"]);
  });
  it("joins a picked machine to its node and to each subnet its cards sit on", () => {
    const band = layoutMachines(map([host({ guests: [guest({ node_id: 2 })] })]), 300, 960).bands[0];
    const lines = machineLines(band, 100, nodes, segments);
    expect(lines).toHaveLength(2);
    expect(lines.some((l) => l.y2 === 90)).toBe(true);
  });
  it("draws nothing for a node or subnet that is not on the map", () => {
    const band = layoutMachines(map([host({ node_id: 99 })]), 300, 960).bands[0];
    expect(machineLines(band, undefined, {}, {})).toEqual([]);
    expect(machineLines(band, 12345, nodes, segments)).toEqual([]);
  });
});

describe("node lookups", () => {
  const m = map([host({ guests: [guest({ node_id: 2 }), guest({ vmid: 9000, node_id: 3, template: true })] })]);
  it("finds the machine a node is, ignoring templates, and the host a node is", () => {
    expect(guestForNode(m, 2)?.guest.vmid).toBe(100);
    expect(guestForNode(m, 3)).toBeUndefined();
    expect(hostForNode(m, 4)?.name).toBe("pve-beast");
    expect(hostForNode(m, 5)).toBeUndefined();
  });
});

describe("formatMemory", () => {
  it("is readable and empty for nothing", () => {
    expect(formatMemory(8 * 1024 ** 3)).toBe("8 GiB");
    expect(formatMemory(1.5 * 1024 ** 3)).toBe("1.5 GiB");
    expect(formatMemory(512 * 1024 ** 2)).toBe("512 MiB");
    expect(formatMemory(undefined)).toBe("");
  });
});
