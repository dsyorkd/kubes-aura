import { describe, expect, it } from "vitest";
import type { PiNode } from "@/api/types";
import { ago, pushSample, sampleOf } from "./history";

const n = (status: PiNode["status"]) => ({ status } as PiNode);

describe("history", () => {
  it("counts ready nodes", () => {
    expect(sampleOf([n("ready"), n("failed"), n("ready")], 5)).toEqual({ at: 5, ready: 2, total: 3 });
  });
  it("ignores same-moment samples and caps at 60", () => {
    let h = pushSample([], { at: 1000, ready: 1, total: 1 });
    expect(pushSample(h, { at: 1500, ready: 0, total: 1 })).toBe(h);
    for (let i = 2; i < 100; i++) h = pushSample(h, { at: i * 1000, ready: 1, total: 1 });
    expect(h).toHaveLength(60);
  });
  it("describes age", () => {
    const now = Date.parse("2026-01-01T12:00:00Z");
    expect(ago("2026-01-01T11:59:50Z", now)).toBe("just now");
    expect(ago("2026-01-01T11:55:00Z", now)).toBe("5m ago");
    expect(ago("2025-12-30T12:00:00Z", now)).toBe("2d ago");
    expect(ago("0001-01-01T00:00:00Z", now)).toBe("never");
  });
});
