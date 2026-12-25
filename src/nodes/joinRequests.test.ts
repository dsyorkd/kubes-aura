import { describe, expect, it } from "vitest";
import { addressDiffers, replacementNotice, timeLeft } from "./joinRequests";

describe("join requests", () => {
  it("notices when the reported address is not the source address", () => {
    expect(addressDiffers({ ip_address: "10.0.0.5", remote_addr: "10.0.0.5" })).toBe(false);
    expect(addressDiffers({ ip_address: "10.0.0.9", remote_addr: "10.0.0.5" })).toBe(true);
    expect(addressDiffers({ ip_address: "", remote_addr: "10.0.0.5" })).toBe(false);
  });
  it("formats the time left", () => {
    const now = Date.parse("2026-12-15T12:00:00Z");
    expect(timeLeft("2026-12-15T12:04:05Z", now)).toBe("4:05");
    expect(timeLeft("2026-12-15T12:00:09Z", now)).toBe("0:09");
    expect(timeLeft("2026-12-15T11:59:00Z", now)).toBe("expired");
    expect(timeLeft("not a date", now)).toBe("expired");
  });
  it("says nothing for a new machine", () => {
    expect(replacementNotice({})).toBeNull();
  });
  it("warns before replacing a node, and mentions a changed certificate", () => {
    const plain = replacementNotice({ replaces_node: { id: 1, name: "pi-4", role: "worker", fingerprint_changed: false } });
    expect(plain?.blocked).toBe(false);
    expect(plain?.text).toContain('"pi-4"');
    expect(plain?.text).not.toContain("certificate");
    const changed = replacementNotice({ replaces_node: { id: 1, name: "pi-4", role: "worker", fingerprint_changed: true } });
    expect(changed?.text).toContain("different certificate");
  });
  it("explains a match by name only, with the node's current MAC address", () => {
    const n = replacementNotice({ replaces_node: { id: 1, name: "pi-7", role: "worker", fingerprint_changed: false, by_name: true, mac_address: "aa:bb:cc:00:01:07" } });
    expect(n?.blocked).toBe(false);
    expect(n?.text).toContain("different MAC address");
    expect(n?.text).toContain("aa:bb:cc:00:01:07");
    expect(n?.text).toContain("another machine");
  });
  it("keeps the certificate warning when the match is by name only", () => {
    const n = replacementNotice({ replaces_node: { id: 1, name: "pi-7", role: "worker", fingerprint_changed: true, by_name: true, mac_address: "aa:bb:cc:00:01:07" } });
    expect(n?.text).toContain("different MAC address");
    expect(n?.text).toContain("different certificate");
    const without = replacementNotice({ replaces_node: { id: 1, name: "pi-7", role: "worker", fingerprint_changed: false, by_name: true } });
    expect(without?.text).not.toContain("certificate");
  });
  it("blocks a cluster server matched by name too, without saying it is the same machine", () => {
    const n = replacementNotice({ replaces_node: { id: 2, name: "pi-1", role: "master", cluster_id: 3, fingerprint_changed: false, by_name: true } });
    expect(n?.blocked).toBe(true);
    expect(n?.text).toContain("different MAC address");
    expect(n?.text).toContain("Remove it from the cluster");
  });
  it("blocks replacing a cluster server", () => {
    const n = replacementNotice({ replaces_node: { id: 2, name: "pi-1", role: "master", cluster_id: 3, fingerprint_changed: false } });
    expect(n?.blocked).toBe(true);
    expect(n?.text).toContain("Remove it from the cluster");
  });
});
