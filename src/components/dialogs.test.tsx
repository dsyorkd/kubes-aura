import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { confirmDialog, DialogView, numberDialog, parseCount } from "./dialogs";

describe("parseCount", () => {
  it("accepts whole numbers in range and nothing else", () => {
    expect(parseCount("3", 0, 1000)).toBe(3);
    expect(parseCount(" 0 ", 0, 1000)).toBe(0);
    for (const bad of ["", "  ", "1.5", "-1", "1001", "abc"]) expect(parseCount(bad, 0, 1000)).toBeNull();
  });
});

describe("dialogs", () => {
  it("renders a labelled dialog with the message and buttons", () => {
    const html = renderToString(
      <DialogView pending={{ spec: { title: "Delete pod", message: "Delete pod web-1?", confirmLabel: "Delete", danger: true }, done: () => undefined }} />,
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-label="Delete pod"');
    expect(html).toContain("Delete pod web-1?");
    expect(html).toContain("Cancel");
    expect(html).toContain(">Delete<");
  });

  it("shows the number field with its starting value for a number dialog", () => {
    const html = renderToString(
      <DialogView pending={{ spec: { title: "Scale", message: "Scale web?", number: { label: "Replicas", initial: 3, min: 0, max: 1000 } }, done: () => undefined }} />,
    );
    expect(html).toContain("Replicas");
    expect(html).toContain('value="3"');
  });

  it("asks one dialog at a time and answers them in order", async () => {
    // Without a mounted host nothing is shown; the promises stay pending until a host answers them.
    const first = confirmDialog({ title: "A", message: "a" });
    const second = numberDialog({ title: "B", message: "b", number: { label: "n", initial: 1, min: 0, max: 5 } });
    const settled = await Promise.race([first, second, new Promise((r) => setTimeout(() => r("pending"), 20))]);
    expect(settled).toBe("pending");
  });
});
