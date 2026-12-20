import { describe, expect, it } from "vitest";
import type { PiNode } from "@/api/types";
import { cleanNetwork, hostClashes, networkProblems, NETWORK_PRESETS, parseCidr } from "./clusterNetwork";

const node = (name: string, ip: string) => ({ id: 1, name, ip_address: ip } as PiNode);

describe("parseCidr", () => {
  it("accepts a normal network", () => expect(parseCidr("10.50.0.0/16")).toMatchObject({ bits: 16, text: "10.50.0.0/16" }));
  it("suggests the masked address", () => expect(parseCidr("10.50.0.7/16")).toContain("10.50.0.0/16"));
  it("rejects junk and odd sizes", () => {
    expect(typeof parseCidr("banana")).toBe("string");
    expect(typeof parseCidr("10.0.0.0/30")).toBe("string");
    expect(typeof parseCidr("300.0.0.0/16")).toBe("string");
  });
});

describe("networkProblems", () => {
  it("is fine when empty or on a preset", () => {
    for (const p of NETWORK_PRESETS) expect(networkProblems(p.network)).toEqual({});
  });
  it("flags overlapping pod and service ranges", () => {
    expect(networkProblems({ pod_cidr: "10.42.0.0/16", service_cidr: "10.42.128.0/17" }).service_cidr).toMatch(/overlap/);
  });
  it("keeps cluster DNS inside the service range, default included", () => {
    expect(networkProblems({ cluster_dns: "192.168.1.1" }).cluster_dns).toMatch(/10\.43\.0\.0\/16/);
    expect(networkProblems({ service_cidr: "10.51.0.0/16", cluster_dns: "10.51.0.10" })).toEqual({});
  });
  it("rejects flannel settings with a bring-your-own CNI", () => {
    expect(networkProblems({ cni: "none", flannel_backend: "vxlan" }).flannel_backend).toBeDefined();
  });
  it("catches a node sitting inside the pod range", () => {
    const p = networkProblems({}, [node("pi-a", "10.42.1.5"), node("pi-b", "192.168.1.5")]);
    expect(p.nodes).toContain("pi-a");
    expect(p.nodes).not.toContain("pi-b");
    expect(hostClashes({ pod_cidr: "172.20.0.0/16" }, [node("pi-a", "10.42.1.5")])).toEqual([]);
  });
});

describe("cleanNetwork", () => {
  it("drops empty fields so defaults apply", () => expect(cleanNetwork({ pod_cidr: " ", tls_sans: [""] })).toBeUndefined());
  it("keeps what was set and ignores a backend with no CNI", () => {
    expect(cleanNetwork({ pod_cidr: "10.50.0.0/16", cni: "none", flannel_backend: "vxlan" })).toEqual({ pod_cidr: "10.50.0.0/16", cni: "none" });
  });
});
