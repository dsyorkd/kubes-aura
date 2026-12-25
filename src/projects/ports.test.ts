import { describe, expect, it } from "vitest";
import type { KubeService } from "@/api/types";
import { clashCheck, portClash } from "./ports";

const svc = (name: string, namespace: string, type: string, ports: string[]) => ({ name, namespace, type, cluster_ip: "", external_ips: [], ports, created_at: "" }) as KubeService;

describe("portClash", () => {
  const all = [svc("grafana", "pi-monitoring", "LoadBalancer", ["9000:30010/TCP"]), svc("db", "pi-web-db-lb", "ClusterIP", ["9001/TCP"]), svc("site", "pi-web-db-lb", "LoadBalancer", ["9002:30011/TCP"])];
  it("names the other project's service that has the port", () => {
    expect(portClash(9000, "The web port", all, "pi-web-db-lb")).toContain("grafana in pi-monitoring");
  });
  it("ignores the project's own namespace and services that take no host port", () => {
    expect(portClash(9002, "The web port", all, "pi-web-db-lb")).toBeNull();
    expect(portClash(9001, "The web port", all, "pi-monitoring")).toBeNull();
    expect(portClash(9003, "The web port", all, "pi-web-db-lb")).toBeNull();
  });
});

describe("clashCheck", () => {
  it("waits only while nothing has loaded and nothing has failed", () => {
    expect(clashCheck({ isPending: true })).toMatchObject({ waiting: true, unavailable: false });
    expect(clashCheck({ isPending: false, data: [] })).toMatchObject({ waiting: false, unavailable: false });
    expect(clashCheck({ isPending: false, isError: true })).toMatchObject({ waiting: false, unavailable: true });
    expect(clashCheck({ isPending: true, data: [] }).waiting).toBe(false);
  });
});
