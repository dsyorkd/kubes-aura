import { describe, expect, it, vi } from "vitest";
import { keyPick } from "./keyPick";

describe("keyPick", () => {
  it("makes a map part a focusable button with a name", () => {
    const p = keyPick(() => {}, "pi-03");
    expect(p).toMatchObject({ role: "button", tabIndex: 0, "aria-label": "pi-03" });
  });
  it("selects on Enter and Space only", () => {
    const pick = vi.fn();
    const p = keyPick(pick, "x");
    for (const key of ["Enter", " ", "a", "Tab"]) p.onKeyDown({ key, preventDefault: () => {} });
    expect(pick).toHaveBeenCalledTimes(2);
  });
});
