import { describe, expect, it } from "vitest";
import { pushSample } from "./history";

describe("pushSample", () => {
  it("keeps the newest values and ignores missing or bad readings", () => {
    let h: number[] = [];
    for (let i = 1; i <= 5; i++) h = pushSample(h, i, 3);
    expect(h).toEqual([3, 4, 5]);
    expect(pushSample(h, undefined)).toBe(h);
    expect(pushSample(h, NaN)).toBe(h);
  });
});
