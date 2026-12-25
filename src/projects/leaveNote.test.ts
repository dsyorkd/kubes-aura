import { describe, expect, it } from "vitest";
import { leaveNote } from "./KubernetesProject";

describe("leaveNote", () => {
  it("lets the person leave when one node does all the work", () => {
    expect(leaveNote(1)).toMatch(/can leave/);
  });
  it("asks to keep the page open when other nodes still have to join", () => {
    expect(leaveNote(3)).toMatch(/Keep this page open/);
  });
});
