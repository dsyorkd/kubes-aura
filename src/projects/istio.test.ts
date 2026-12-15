import { describe, expect, it } from "vitest";
import { PRESETS, checks, egressManifest, ingressManifest, installCommand, isCidr, isHost, parseHosts, problems, summary } from "./istio";
import { PROJECTS } from "./catalog";

const preset = (id: string) => PRESETS.find((p) => p.id === id)!.config;

describe("istio project", () => {
  it("is in the catalog with its own walkthrough", () => {
    const p = PROJECTS.find((x) => x.id === "istio-networking")!;
    expect(p.path).toBe("/projects/istio");
    expect(p.level).toBe("advanced");
  });
  it("every preset is valid", () => {
    for (const p of PRESETS) expect(problems(p.config), p.id).toEqual([]);
  });
  it("validates hosts and CIDRs", () => {
    expect(isHost("example.com")).toBe(true);
    expect(isHost("a.b-c.io")).toBe(true);
    for (const bad of ["localhost", "x y.com", "a.com; rm -rf /", "-a.com", "a..com", "a.com\nb"]) expect(isHost(bad), bad).toBe(false);
    expect(isCidr("192.168.1.0/24")).toBe(true);
    for (const bad of ["192.168.1.0", "300.1.1.1/8", "10.0.0.0/33", "10.0.0.0/8; x"]) expect(isCidr(bad), bad).toBe(false);
  });
  it("reports missing hosts and bad ranges", () => {
    expect(problems({ ...preset("locked-egress"), allowedHosts: [] })[0]).toMatch(/at least one/);
    expect(problems({ ...preset("zero-trust"), lanCidr: "nope" })[0]).toMatch(/LAN range/);
    expect(problems({ ...preset("open"), allowedHosts: ["bad host"], lanCidr: "x" })).toEqual([]);
  });
  it("parses host text", () => {
    expect(parseHosts("A.com, b.com  a.com\nc.com")).toEqual(["a.com", "b.com", "c.com"]);
  });
  it("install flags follow the design", () => {
    expect(installCommand(preset("open"))).not.toMatch(/REGISTRY_ONLY|egressGateways/);
    expect(installCommand(preset("locked-egress"))).toMatch(/REGISTRY_ONLY/);
    expect(installCommand(preset("locked-egress"))).not.toMatch(/egressGateways/);
    expect(installCommand(preset("zero-trust"))).toMatch(/egressGateways\[0\]\.enabled=true/);
    expect(installCommand(preset("open"))).toMatch(/memory=256Mi/);
  });
  it("ingress manifests", () => {
    expect(ingressManifest(preset("open"))).toMatch(/Nothing to apply/);
    expect(ingressManifest({ ...preset("open"), strictMtls: true })).toMatch(/PeerAuthentication/);
    expect(ingressManifest(preset("read-only"))).toMatch(/methods: \["GET", "HEAD"\]/);
    expect(ingressManifest(preset("zero-trust"))).toMatch(/ipBlocks: \["192\.168\.0\.0\/16"\]/);
  });
  it("egress manifests", () => {
    expect(egressManifest(preset("open"))).toMatch(/Nothing to apply/);
    const entry = egressManifest(preset("locked-egress"));
    expect(entry).toMatch(/kind: ServiceEntry/);
    expect(entry).not.toMatch(/kind: Gateway/);
    const gw = egressManifest({ ...preset("zero-trust"), allowedHosts: ["example.com", "api.github.com"] });
    expect(gw.match(/kind: ServiceEntry/g)).toHaveLength(2);
    expect(gw.match(/kind: VirtualService/g)).toHaveLength(2);
    expect(gw).toMatch(/kind: Gateway/);
    expect(gw).toMatch(/name: api-github-com/);
  });
  it("checks cover each policy", () => {
    expect(checks(preset("open")).map((c) => c.expect)).toEqual(["hello from the mesh", "200"]);
    const zt = checks(preset("zero-trust")).map((c) => c.title).join("|");
    expect(zt).toMatch(/outside your LAN/);
    expect(zt).toMatch(/egress gateway/);
    expect(zt).toMatch(/without a sidecar/);
    expect(checks(preset("read-only")).some((c) => c.expect === "403")).toBe(true);
  });
  it("summary describes the choices", () => {
    expect(summary(preset("zero-trust")).join(" ")).toMatch(/192\.168\.0\.0\/16.*egress gateway.*mutual TLS/);
  });
});
