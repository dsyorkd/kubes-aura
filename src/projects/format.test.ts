import { describe, expect, it } from "vitest";
import type { PiNode } from "@/api/types";
import { GB, appBadge, describeNode } from "./format";

describe("describeNode", () => {
  it("names the node with its memory and address", () => {
    expect(describeNode({ name: "pi-03", memory: 4 * GB, ip_address: "10.0.0.3" } as PiNode)).toBe("pi-03 · 4 GB · 10.0.0.3");
  });
  it("does not make up a memory size", () => {
    expect(describeNode({ name: "pi-04", ip_address: "10.0.0.4" } as PiNode)).toBe("pi-04 · ? GB · 10.0.0.4");
  });
});

describe("appBadge", () => {
  it("maps each app phase to a badge", () => {
    expect(appBadge({ phase: "running" })).toBe("ready");
    expect(appBadge({ phase: "failed" })).toBe("failed");
    expect(appBadge({ phase: "stopped" })).toBe("maintenance");
    expect(appBadge({ phase: "deploying" })).toBe("provisioning");
    expect(appBadge(undefined)).toBe("provisioning");
  });
});
