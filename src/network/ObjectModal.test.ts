import { describe, expect, it } from "vitest";
import { editedConfig } from "./ObjectModal";

const num = (k: string) => k === "vlan";

describe("editedConfig", () => {
  it("leaves values that were not edited as they were, lists included", () => {
    const out = editedConfig({ announce_from: ["a", "b"], vlan: 20, note: "x" }, { announce_from: "a, b", vlan: "20", note: "x" }, new Set(["note"]), num);
    expect(out).toEqual({ announce_from: ["a", "b"], vlan: 20, note: "x" });
  });
  it("removes a field that was emptied", () => {
    expect(editedConfig({ note: "old", vlan: 5 }, { note: "", vlan: "5" }, new Set(["note"]), num)).toEqual({ vlan: 5 });
  });
  it("turns an edited number into a number", () => {
    expect(editedConfig({ vlan: 5 }, { vlan: "7" }, new Set(["vlan"]), num)).toEqual({ vlan: 7 });
  });
  it("writes every filled field of a new object and skips empty ones", () => {
    expect(editedConfig(undefined, { vlan: "9", note: "" }, new Set(), num)).toEqual({ vlan: 9 });
  });
});
