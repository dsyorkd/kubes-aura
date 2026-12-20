import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { NetNode } from "@/api/types";
import { DevicePanel, deviceTitle, NodePanel, primaryAddress, segmentLabel } from "./panels";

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
