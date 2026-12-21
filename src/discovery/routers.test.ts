import { describe, expect, it } from "vitest";
import { checkCommand, routerGuide } from "./routers";

describe("routerGuide", () => {
  const ips = ["192.168.4.12", "192.168.4.13"];
  it("writes a forwarding line per node, for the fleet domain only", () => {
    expect(routerGuide("pihole", "fleet.home.arpa", ips).snippet).toBe("server=/fleet.home.arpa/192.168.4.12\nserver=/fleet.home.arpa/192.168.4.13");
    expect(routerGuide("dnsmasq", "fleet.home.arpa", ips).snippet).toContain("dhcp.@dnsmasq[0].server='/fleet.home.arpa/192.168.4.13'");
    expect(routerGuide("unbound", "fleet.home.arpa", ips).snippet).toBe('forward-zone:\n  name: "fleet.home.arpa."\n  forward-addr: 192.168.4.12\n  forward-addr: 192.168.4.13');
  });
  it("never suggests making a node the main resolver", () => {
    for (const k of ["unifi", "dnsmasq", "pihole", "opnsense", "unbound", "other"]) {
      const text = JSON.stringify(routerGuide(k, "fleet.home.arpa", ips)).toLowerCase();
      expect(text).not.toMatch(/primary dns|main dns server (to|=)/);
    }
    expect(routerGuide("other", "x.home.arpa", ips).steps.join(" ")).toContain("Do not make a node your router's main DNS server");
  });
  it("uses a placeholder while no node is known", () => {
    expect(routerGuide("pihole", "fleet.home.arpa", []).snippet).toContain("<node address>");
  });
  it("gives a check command", () => {
    expect(checkCommand("fleet.home.arpa")).toBe("dig +short PTR _pi-controller._tcp.fleet.home.arpa");
  });
});
