import { describe, expect, it } from "vitest";
import type { NetCluster, NetOverlay, NetworkMap } from "@/api/types";
import type { NetNode } from "@/api/types";
import { clusterLines, clusterTitle, hostNetworks, layoutVirtual, overlayLines, virtualMembership } from "./virtual";

const cluster = (over: Partial<NetCluster> = {}): NetCluster => ({
  id: 1, name: "lab", status: "active", cni: "flannel", flannel_backend: "vxlan", pod_cidr: "10.42.0.0/16", service_cidr: "10.43.0.0/16",
  reachable: true, nodes: [{ node_id: 4, name: "pi-04", pod_cidrs: ["10.42.0.0/24"], ready: true }, { name: "stranger", pod_cidrs: [], ready: false }],
  exposed: [{ name: "web", namespace: "shop", type: "LoadBalancer", cluster_ip: "10.43.0.9", external_ips: ["192.168.4.200"], ports: ["80/TCP"] }],
  service_count: 5, ingresses: [{ name: "shop", namespace: "shop", hosts: ["shop.lab"], addresses: [], services: ["web"] }], policy_count: 0, ...over,
});
const map = (clusters?: NetCluster[], overlays?: NetOverlay[]): NetworkMap => ({ nodes: [], segments: [], devices: [], links: [], clusters, overlays });

describe("layoutVirtual", () => {
  it("is empty for an older controller that sends no clusters", () => {
    expect(layoutVirtual(map(), 300, 960)).toEqual({ clusters: [], height: 300 });
  });
  it("puts nodes first, then what the cluster exposes, below the physical map", () => {
    const l = layoutVirtual(map([cluster()]), 300, 960);
    const band = l.clusters[0];
    expect(band.box.y).toBe(300);
    const kinds = band.chips.map((c) => c.kind);
    expect(kinds).toEqual(["node", "node", "service", "ingress"]);
    const lastNode = band.chips.filter((c) => c.kind === "node").at(-1)!;
    const svc = band.chips.find((c) => c.kind === "service")!;
    expect(svc.box.y).toBeGreaterThan(lastNode.box.y);
    expect(svc.sub).toContain("192.168.4.200");
    expect(l.height).toBe(band.box.y + band.box.h);
  });
  it("caps what it draws and says how many are left", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ name: `s${i}`, namespace: "x", type: "NodePort", cluster_ip: "10.43.0.1", external_ips: [], ports: ["80:30080/TCP"] }));
    const band = layoutVirtual(map([cluster({ exposed: many, ingresses: [] })]), 0, 960).clusters[0];
    const more = band.chips.find((c) => c.kind === "more");
    expect(more?.label).toBe("+8 more");
    expect(band.chips.filter((c) => c.kind === "service")).toHaveLength(12);
  });
  it("stacks clusters without overlap and names the CNI", () => {
    const l = layoutVirtual(map([cluster(), cluster({ id: 2, name: "edge", cni: "none", flannel_backend: undefined })]), 0, 960);
    expect(l.clusters[1].box.y).toBeGreaterThanOrEqual(l.clusters[0].box.y + l.clusters[0].box.h);
    expect(l.clusters[1].title).toBe("edge · your own CNI");
    expect(clusterTitle(cluster())).toBe("lab · flannel vxlan");
  });
});

describe("lines and membership", () => {
  const boxes = { 1: { x: 0, y: 0, w: 10, h: 10 }, 2: { x: 100, y: 0, w: 10, h: 10 }, 3: { x: 200, y: 0, w: 10, h: 10 } };
  const members = (ids: number[]) => ids.map((node_id) => ({ node_id, interface: "wg0" }));
  it("draws a mesh for a few members and a star for many", () => {
    expect(overlayLines({ id: "o", kind: "wireguard", label: "WG", members: members([1, 2, 3]) }, boxes)).toHaveLength(3);
    const many = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [i + 1, { x: i * 20, y: 0, w: 10, h: 10 }]));
    expect(overlayLines({ id: "o", kind: "wireguard", label: "WG", members: members([1, 2, 3, 4, 5, 6, 7, 8]) }, many)).toHaveLength(7);
    expect(overlayLines({ id: "o", kind: "vpn", label: "TS", members: members([9]) }, boxes)).toEqual([]);
  });
  it("links cluster node chips to the nodes they run on, skipping unknown nodes", () => {
    const band = layoutVirtual(map([cluster()]), 300, 960).clusters[0];
    const lines = clusterLines(band, { 4: { x: 10, y: 100, w: 150, h: 56 } });
    expect(lines).toHaveLength(1);
    expect(lines[0].y2).toBe(156);
  });
  it("tells which clusters and overlays a node is in", () => {
    const m = map([cluster()], [{ id: "o", kind: "vxlan", label: "Flannel VXLAN", members: [{ node_id: 4, interface: "flannel.1" }] }]);
    expect(virtualMembership(m, 4).clusters).toHaveLength(1);
    expect(virtualMembership(m, 4).overlays).toHaveLength(1);
    expect(virtualMembership(m, 5)).toEqual({ clusters: [], overlays: [] });
    expect(virtualMembership(map(), 4)).toEqual({ clusters: [], overlays: [] });
  });
});

describe("hostNetworks", () => {
  const ifc = (name: string, addr: string[] | null, up = true) => ({ name, mac: "", mtu: 1500, up, addresses: addr as string[], kind: "bridge" });
  const node = (interfaces: NetNode["interfaces"]): NetNode => ({ id: 1, name: "k3s-01", ip_address: "192.168.4.171", status: "ready", reachable: true, interfaces });
  it("names Docker, libvirt and LXD bridges and ignores pod networks and idle bridges", () => {
    const got = hostNetworks(node([
      ifc("docker0", ["172.17.0.1/16"]), ifc("br-1a2b3c4d5e6f", ["172.18.0.1/16"]), ifc("virbr0", ["192.168.122.1/24"]), ifc("lxdbr0", ["10.10.10.1/24"]),
      ifc("cni0", ["10.42.0.1/24"]), ifc("flannel.1", ["10.42.0.0/32"]), ifc("br0", ["192.168.4.9/24"]),
      ifc("docker1", ["172.19.0.1/16"], false), ifc("virbr1", null), ifc("virbr2", ["169.254.1.1/16"]),
    ]));
    expect(got.map((h) => h.name)).toEqual(["docker0", "br-1a2b3c4d5e6f", "virbr0", "lxdbr0"]);
    expect(got[2]).toEqual({ name: "virbr0", label: "libvirt virtual machines", cidr: "192.168.122.1/24" });
  });
  it("copes with a node that reported no interfaces", () => {
    expect(hostNetworks(node(undefined as unknown as NetNode["interfaces"]))).toEqual([]);
  });
});
