import { describe, expect, it } from "vitest";
import { PRESETS, expiryTone, issueRequest, splitList } from "./ServiceCerts";

describe("ServiceCerts", () => {
  it("has the four products Spencer named, each with install steps", () => {
    for (const id of ["proxmox", "truenas", "grafana", "prometheus"]) {
      expect(PRESETS.find((p) => p.id === id)?.steps.length).toBeGreaterThan(20);
    }
  });

  it("splits names on commas and spaces", () => {
    expect(splitList("a.lan, b.lan  10.0.0.1")).toEqual(["a.lan", "b.lan", "10.0.0.1"]);
  });

  it("builds the request or says what is missing", () => {
    expect(issueRequest("", "a.lan", "", 365, "")).toMatch(/what the certificate is for/);
    expect(issueRequest("x", "", " ", 365, "")).toMatch(/name or address/);
    expect(issueRequest("x", "a.lan", "", 900, "")).toMatch(/825/);
    expect(issueRequest(" Grafana ", "g.lan", "10.0.0.5", 90, "  ")).toEqual({ label: "Grafana", names: ["g.lan"], ips: ["10.0.0.5"], ttl_days: 90, csr: undefined });
  });

  it("flags a certificate within the warning window and one that has expired", () => {
    expect(expiryTone(100, 30)).toBe("ok");
    expect(expiryTone(30, 30)).toBe("soon");
    expect(expiryTone(-1, 30)).toBe("expired");
  });
});
