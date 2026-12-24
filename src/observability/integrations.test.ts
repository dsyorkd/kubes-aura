import { describe, expect, it } from "vitest";
import type { PiNode } from "@/api/types";
import { cleanUrl, forget, loadSaved, promtailConfig, prometheusConfig, save } from "./integrations";

const node = (ip: string, name = "pi") => ({ ip_address: ip, name } as PiNode);
const store = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe("cleanUrl", () => {
  it("adds http and trims trailing slashes", () => {
    expect(cleanUrl("192.168.1.5:3000/")).toBe("http://192.168.1.5:3000");
    expect(cleanUrl("https://grafana.lan/d/abc/")).toBe("https://grafana.lan/d/abc");
  });
  it("rejects other schemes, credentials and junk", () => {
    expect(cleanUrl("javascript:alert(1)")).toBeUndefined();
    expect(cleanUrl("ftp://host")).toBeUndefined();
    expect(cleanUrl("http://user:pw@host")).toBeUndefined();
    expect(cleanUrl("  ")).toBeUndefined();
  });
});

describe("saved endpoints", () => {
  it("round trips and drops invalid or unknown entries", () => {
    const s = store();
    save({ grafana: "http://10.0.0.2:3000" }, s);
    expect(loadSaved(s)).toEqual({ grafana: "http://10.0.0.2:3000" });
    s.setItem("pi-controller.observability", JSON.stringify({ grafana: "javascript:x", evil: "http://x", loki: "10.0.0.3:3100" }));
    expect(loadSaved(s)).toEqual({ loki: "http://10.0.0.3:3100" });
    s.setItem("pi-controller.observability", "not json");
    expect(loadSaved(s)).toEqual({});
  });
});

describe("generated config", () => {
  it("lists every node as a node_exporter target", () => {
    const cfg = prometheusConfig([node("10.0.0.4"), node("10.0.0.5")]);
    expect(cfg).toContain("targets: ['10.0.0.4:9100', '10.0.0.5:9100']");
  });
  it("leaves a placeholder when there are no nodes", () => {
    expect(prometheusConfig([])).toContain("<pi-ip>:9100");
  });
  it("points promtail at Loki", () => {
    const cfg = promtailConfig("http://10.0.0.9:3100/", node("10.0.0.4", "pi-04"));
    expect(cfg).toContain("url: http://10.0.0.9:3100/loki/api/v1/push");
    expect(cfg).toContain('host: "pi-04"');
  });
});

describe("forget", () => {
  it("removes one tool's saved address and keeps the others", () => {
    const data: Record<string, string> = { [Object.keys({})[0] ?? "x"]: "" };
    const store = { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => { data[k] = v; } };
    save({ netdata: "http://10.0.0.5:19999", grafana: "http://10.0.0.2:3000" }, store);
    forget("netdata", store);
    expect(loadSaved(store)).toEqual({ grafana: "http://10.0.0.2:3000" });
  });
});
