import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import FleetDns from "./FleetDns";
import type { DnsSdStatus, UnifiStatus } from "@/api/types";

const base: DnsSdStatus = {
  domain: "fleet.home.arpa",
  serve: true,
  runtime: { running: true, listening: ["192.168.4.12:53"] },
  forwarders: ["192.168.4.12", "192.168.4.13"],
  unifi: { configured: false, allow_changes: false, forwards: [], missing: [] },
};
const unifiOff: UnifiStatus = { url: "https://192.168.4.1", has_key: false, insecure_tls: true, configured: false, allow_changes: false };

function html(dns: DnsSdStatus, unifi: UnifiStatus) {
  const qc = new QueryClient();
  qc.setQueryData(["dnssd"], dns);
  qc.setQueryData(["network", "unifi"], unifi);
  const out = renderToString(<QueryClientProvider client={qc}><FleetDns /></QueryClientProvider>);
  return out.split("<!-- -->").join("").split("&#x27;").join("'"); // React's text separators and escaping
}

describe("FleetDns", () => {
  it("shows router steps with the forwarders and a check command when UniFi is not connected", () => {
    const out = html(base, unifiOff);
    expect(out).toContain("answers DNS for fleet.home.arpa");
    expect(out).toContain("192.168.4.13");
    expect(out).toContain("Do not make a node your router's main DNS server");
    expect(out).toContain("dig +short PTR _pi-controller._tcp.fleet.home.arpa");
    expect(out).toContain("Console address"); // the UniFi connect card, for zero-touch setup
  });

  it("asks before changing a read-only UniFi, and does not offer setup yet", () => {
    const dns = { ...base, unifi: { configured: true, allow_changes: false, forwards: [], missing: [] } };
    const out = html(dns, { ...unifiOff, configured: true, has_key: true });
    expect(out).toContain("Allow Pi Controller to change UniFi");
    expect(out).not.toContain("Set up UniFi for me");
  });

  it("offers one-click setup once changes are allowed, then shows it is done", () => {
    const todo = { ...base, unifi: { configured: true, allow_changes: true, forwards: [], missing: ["192.168.4.12", "192.168.4.13"] } };
    const unifi = { ...unifiOff, configured: true, has_key: true, allow_changes: true };
    expect(html(todo, unifi)).toContain("Set up UniFi for me");
    const done = { ...base, unifi: { configured: true, allow_changes: true, forwards: [{ id: "1", domain: "fleet.home.arpa", ip_address: "192.168.4.12", enabled: true }], missing: [] } };
    const out = html(done, unifi);
    expect(out).toContain("UniFi forwards fleet.home.arpa to 192.168.4.12");
    expect(out).not.toContain("Set up UniFi for me");
    expect(out).toContain("Remove the forwarding");
  });

  it("shows why serving failed", () => {
    const out = html({ ...base, runtime: { running: false, listening: null, error: "listen udp :53: permission denied" } }, unifiOff);
    expect(out).toContain("could not start answering DNS: listen udp :53: permission denied");
  });

  it("only shows later steps once a domain is chosen", () => {
    const out = html({ ...base, domain: "", serve: false, forwarders: [] }, unifiOff);
    expect(out).toContain("Pick a domain");
    expect(out).not.toContain("Tell your router");
  });
});
