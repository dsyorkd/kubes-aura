import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { NetCluster, NetNode } from "@/api/types";
import { ClusterPanel, DevicePanel, deviceTitle, GuestPanel, HypervisorPanel, NodePanel, NodeVirtual, OverlayPanel, primaryAddress, segmentLabel } from "./panels";

// The controller sends `null` for a list that is empty in Go (an interface with
// no address, a node with no DNS servers). Selecting such a node used to blank the page.
const fromWire = (json: string) => JSON.parse(json) as NetNode;

const awkward = fromWire(JSON.stringify({
  id: 2, name: "pi-04", ip_address: "192.168.4.14", status: "ready", reachable: true, gateway: "192.168.4.1", dns_servers: null,
  interfaces: [
    { name: "eth0", mac: "aa", mtu: 1500, up: true, addresses: ["192.168.4.14/24"], kind: "physical" },
    { name: "veth1234", mac: "bb", mtu: 1500, up: true, addresses: null, kind: "virtual" },
    { name: "wlan0", mac: "cc", mtu: 1500, up: true, addresses: null, kind: "wifi" },
  ],
}));

describe("NodePanel with lists the server sent as null", () => {
  it("renders every interface", () => {
    const html = renderToString(<MemoryRouter><NodePanel node={awkward} /></MemoryRouter>);
    expect(html).toContain("veth1234");
    expect(html).toContain("wlan0");
  });
  it("still finds the address to show on the map", () => {
    expect(primaryAddress(awkward)).toBe("192.168.4.14");
    expect(primaryAddress({ ...awkward, interfaces: [{ ...awkward.interfaces[2] }] })).toBe("192.168.4.14");
  });
  it("copes with a node that has no interfaces list at all", () => {
    const bare = { ...awkward, interfaces: null } as unknown as NetNode;
    expect(() => renderToString(<MemoryRouter><NodePanel node={bare} /></MemoryRouter>)).not.toThrow();
    expect(primaryAddress(bare)).toBe("192.168.4.14");
  });
});

describe("UniFi details", () => {
  const udm = { id: "unifi-d1", kind: "router", name: "Dream Machine", ip: "192.168.4.1", model: "UDM-Pro", state: "ONLINE", source: "unifi" };
  it("titles a UniFi device by its name and an inferred gateway by its kind", () => {
    expect(deviceTitle(udm)).toBe("Dream Machine");
    expect(deviceTitle({ id: "gw", kind: "router", name: "Gateway", ip: "192.168.4.1" })).toBe("Router");
  });
  it("says where the device came from", () => {
    expect(renderToString(<DevicePanel device={udm} />)).toContain("UDM-Pro");
    expect(renderToString(<DevicePanel device={udm} />)).toContain("UniFi console");
    expect(renderToString(<DevicePanel device={{ id: "gw", kind: "router", name: "Gateway", ip: "10.0.0.1" }} />)).toContain("default gateway");
  });
  it("puts the UniFi network name in the segment label", () => {
    expect(segmentLabel({ id: "a", kind: "vlan", cidr: "10.0.20.0/24", vlan_id: 20, name: "IoT" })).toBe("IoT · VLAN 20 · 10.0.20.0/24");
    expect(segmentLabel({ id: "a", kind: "lan", cidr: "10.0.0.0/24" })).toBe("LAN · 10.0.0.0/24");
  });
});

describe("virtual layer panels", () => {
  const c: NetCluster = {
    id: 3, name: "lab", status: "active", cni: "flannel", flannel_backend: "vxlan", pod_cidr: "10.42.0.0/16", service_cidr: "10.43.0.0/16", reachable: true,
    nodes: [], exposed: [{ name: "web", namespace: "shop", type: "LoadBalancer", cluster_ip: "10.43.0.9", external_ips: ["192.168.4.200"], ports: ["80/TCP"] }],
    service_count: 1, ingresses: [{ name: "shop", namespace: "shop", hosts: ["shop.lab"], addresses: [], services: ["web"] }], policy_count: 1,
    policies: [{ namespace: "shop", name: "default-deny", all_pods: true, ingress: true, egress: false, deny_all: true }], denies_by_default: ["shop"],
  };
  it("shows a cluster's ranges, what it exposes and a lesson", () => {
    const html = renderToString(<MemoryRouter><ClusterPanel cluster={c} /></MemoryRouter>);
    for (const want of ["10.42.0.0/16", "10.43.0.0/16", "192.168.4.200", "shop.lab", "Policies", "Learn:"]) expect(html).toContain(want);
  });
  it("lists policies and says where traffic is denied by default", () => {
    const html = renderToString(<MemoryRouter><ClusterPanel cluster={c} /></MemoryRouter>);
    expect(html).toContain("Deny by default in shop");
    expect(html).toContain("shop/default-deny");
    expect(html).toContain("blocks all");
  });
  it("shows hosted container networks under a node", () => {
    expect(renderToString(<NodeVirtual clusters={[]} overlays={[]} hosted={[{ name: "docker0", label: "Docker containers", cidr: "172.17.0.1/16" }]} />)).toContain("docker0");
  });
  it("says when it could not read the cluster", () => {
    const html = renderToString(<MemoryRouter><ClusterPanel cluster={{ ...c, reachable: false, error: "The cluster's Kubernetes API is unreachable" }} /></MemoryRouter>);
    expect(html).toContain("unreachable");
  });
  it("lists an overlay's members by node name", () => {
    const html = renderToString(<OverlayPanel overlay={{ id: "o", kind: "wireguard", label: "WireGuard wg0", members: [{ node_id: 5, interface: "wg0", address: "10.9.0.2/24" }] }} nodeName={(id) => `pi-0${id}`} />);
    expect(html).toContain("pi-05");
    expect(html).toContain("10.9.0.2/24");
  });
  it("renders nothing for a node in no cluster or tunnel", () => {
    expect(renderToString(<NodeVirtual clusters={[]} overlays={[]} />)).toBe("");
    expect(renderToString(<NodeVirtual clusters={[c]} overlays={[]} />)).toContain("lab");
  });
});

describe("Proxmox panels", () => {
  const nic = { name: "net0", model: "virtio", mac: "bc:24:11:aa:00:01", bridge: "vmbr0", vlan: 20, segment: "10.20.0.0/24" };
  const g = { vmid: 100, name: "k3s-01", kind: "vm" as const, status: "running", cpus: 4, memory_bytes: 8 * 1024 ** 3, node_id: 2, match: "mac" as const, nics_known: true, nics: [nic] };
  const h = { id: "pve:pve-beast", kind: "proxmox" as const, name: "pve-beast", status: "online", ip: "192.168.4.20", node_id: 4, guests: [g, { ...g, vmid: 9000, template: true }],
    bridges: [{ name: "vmbr0", type: "bridge", cidr: "192.168.4.20/24", ports: ["eno1"], vlan_aware: true, segment: "192.168.4.0/24" }, { name: "vmbr1", type: "bridge", ports: [] }] };
  const render = (el: JSX.Element) => renderToString(<MemoryRouter>{el}</MemoryRouter>);
  const segmentName = (id: string) => `Segment ${id}`;

  it("shows a host's bridges and counts machines without templates", () => {
    const html = render(<HypervisorPanel host={h} segmentName={segmentName} />);
    expect(html).toContain("vmbr0");
    expect(html).toContain("VLAN aware");
    expect(html).toContain("no port: internal only");
    expect(html).toContain("Segment 192.168.4.0/24");
    expect(html).toContain("This host is a node");
    expect(html).toContain("of 1");
  });
  it("says so when a host's bridges are not read yet", () => {
    expect(render(<HypervisorPanel host={{ ...h, bridges: [] }} segmentName={segmentName} />)).toContain("haven&#x27;t been read yet");
  });
  it("shows a machine's cards, where they sit and which node it is", () => {
    const html = render(<GuestPanel host={h} guest={g} segmentName={segmentName} nodeName={() => "k3s-01"} />);
    expect(html).toContain("bridge vmbr0 · VLAN 20");
    expect(html).toContain("bc:24:11:aa:00:01");
    expect(html).toContain("Segment 10.20.0.0/24");
    expect(html).toContain("8 GiB");
    expect(html).toContain("matched by the same network card address");
  });
  it("copes with a machine whose cards are unknown or absent", () => {
    expect(render(<GuestPanel host={h} guest={{ ...g, nics_known: false, nics: [], node_id: undefined, match: undefined }} segmentName={segmentName} nodeName={() => ""} />)).toContain("haven&#x27;t been read yet");
    expect(render(<GuestPanel host={h} guest={{ ...g, nics: [], node_id: undefined }} segmentName={segmentName} nodeName={() => ""} />)).toContain("No network card is configured");
  });
  it("tells a node it is a machine on a host, or a host", () => {
    const html = render(<NodeVirtual clusters={[]} overlays={[]} machine={{ host: h, guest: g }} />);
    expect(html).toContain("Virtual machine 100 on Proxmox host");
    expect(render(<NodeVirtual clusters={[]} overlays={[]} runs={h} />)).toContain("Proxmox host with 1 virtual machines and containers");
  });
});
