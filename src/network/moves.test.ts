import { describe, expect, it } from "vitest";
import { moveFailureMessage, sendInOrder } from "./moves";

describe("sendInOrder", () => {
  it("sends one after another and returns nothing when all work", async () => {
    const seen: string[] = [];
    const failed = await sendInOrder([{ label: "a", update: 1 }, { label: "b", update: 2 }], async (u) => { seen.push(`start ${u}`); await Promise.resolve(); seen.push(`end ${u}`); });
    expect(failed).toEqual([]);
    expect(seen).toEqual(["start 1", "end 1", "start 2", "end 2"]);
  });
  it("reports a failure that is followed by a success, and keeps going", async () => {
    const sent: number[] = [];
    const failed = await sendInOrder([{ label: "group", update: 1 }, { label: "switch", update: 2 }, { label: "router", update: 3 }], async (u) => {
      if (u === 1) throw new Error("conflict");
      sent.push(u);
    });
    expect(failed).toEqual(["group (conflict)"]);
    expect(sent).toEqual([2, 3]);
  });
});

describe("moveFailureMessage", () => {
  it("says nothing when everything worked", () => {
    expect(moveFailureMessage(3, [])).toBeNull();
  });
  it("says how many moved and which did not", () => {
    const m = moveFailureMessage(3, ["switch (boom)"]);
    expect(m).toContain("Moved 2 of 3");
    expect(m).toContain("switch (boom)");
  });
  it("does not say anything moved when all failed", () => {
    expect(moveFailureMessage(2, ["a (x)", "b (y)"])).toMatch(/^Could not move that/);
  });
});
