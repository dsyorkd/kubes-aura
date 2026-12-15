import { describe, expect, it } from "vitest";
import type { AppStatus } from "@/api/types";
import { adminUrl, failureHint, formProblems, isPresent, settingsOf } from "./pihole";

const ok = { nodeId: 1, timezone: "Europe/London", webPort: "8081", password: "" };

describe("pihole form", () => {
  it("accepts a blank password and defaults", () => {
    expect(formProblems(ok)).toEqual([]);
    expect(settingsOf(ok)).toEqual({ timezone: "Europe/London", web_port: "8081" });
  });
  it("sends a password only when given", () => {
    expect(settingsOf({ ...ok, password: "hunter2hunter2" }).password).toBe("hunter2hunter2");
  });
  it("flags a missing node, short or spaced password, bad zone and bad ports", () => {
    expect(formProblems({ ...ok, nodeId: 0 })).toHaveLength(1);
    expect(formProblems({ ...ok, password: "short" })).toHaveLength(1);
    expect(formProblems({ ...ok, password: "has space here" })).toHaveLength(1);
    expect(formProblems({ ...ok, timezone: "Mars Base; rm" })).toHaveLength(1);
    expect(formProblems({ ...ok, webPort: "53" })).toHaveLength(1);
    expect(formProblems({ ...ok, webPort: "70000" })).toHaveLength(1);
    expect(formProblems({ ...ok, webPort: "abc" })).toHaveLength(1);
  });
});

describe("pihole status helpers", () => {
  const running: AppStatus = { app: "pihole", node_id: 1, phase: "running", endpoints: [{ name: "web", port: 8081, protocol: "tcp" }, { name: "dns", port: 53, protocol: "udp" }] };
  it("builds the admin URL from the web endpoint", () => {
    expect(adminUrl("10.0.0.5", running)).toBe("http://10.0.0.5:8081/admin");
    expect(adminUrl("10.0.0.5", { ...running, endpoints: [{ name: "web", port: 80, protocol: "tcp" }] })).toBe("http://10.0.0.5/admin");
    expect(adminUrl("10.0.0.5", { ...running, endpoints: [] })).toBeUndefined();
    expect(adminUrl("10.0.0.5")).toBeUndefined();
  });
  it("knows when the app is on the node", () => {
    expect(isPresent("running")).toBe(true);
    expect(isPresent("failed")).toBe(true);
    expect(isPresent("not_deployed")).toBe(false);
    expect(isPresent(undefined)).toBe(false);
  });
  it("explains common failures", () => {
    expect(failureHint("docker run failed: port is already allocated")).toMatch(/port 53/);
    expect(failureHint("Docker install failed")).toMatch(/Docker/);
    expect(failureHint("")).toMatch(/internet/);
  });
});
