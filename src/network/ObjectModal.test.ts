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

import { applyEdit, diffEdit } from "./ObjectModal";

describe("saving an edit on top of the latest copy", () => {
  const opened = { name: "gw", parent_id: undefined, config: { vlan: 5, note: "old", announce_from: ["a"] } };
  it("sends only what the person changed", () => {
    const after = { name: "gw", parent_id: undefined, config: { vlan: 5, note: "new", announce_from: ["a"] } };
    expect(diffEdit(opened, after)).toEqual({ set: { note: "new" }, remove: [] });
  });
  it("keeps a field someone else changed meanwhile, and the position", () => {
    const changes = diffEdit(opened, { name: "gw", parent_id: undefined, config: { vlan: 5, note: "new", announce_from: ["a"] } });
    const latest = { id: 1, x: 300, y: 40, name: "gw", parent_id: undefined, config: { vlan: 9, note: "old", announce_from: ["a", "b"] } };
    expect(applyEdit(latest, changes)).toEqual({ id: 1, x: 300, y: 40, name: "gw", parent_id: undefined, config: { vlan: 9, note: "new", announce_from: ["a", "b"] } });
  });
  it("removes an emptied field and renames only when the name changed", () => {
    const changes = diffEdit(opened, { name: "edge", parent_id: undefined, config: { vlan: 5, announce_from: ["a"] } });
    expect(changes).toEqual({ name: "edge", set: {}, remove: ["note"] });
    expect(applyEdit({ name: "gw", config: { vlan: 5, note: "old", extra: 1 } }, changes)).toEqual({ name: "edge", config: { vlan: 5, extra: 1 } });
  });
});
