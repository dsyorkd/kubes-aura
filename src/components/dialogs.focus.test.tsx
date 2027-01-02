// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { DialogView, type DialogSpec } from "./dialogs";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const cleanups: (() => void)[] = [];
afterEach(() => { cleanups.splice(0).forEach((f) => f()); });

async function open(spec: DialogSpec, done: (a: number | boolean | null) => void = () => undefined) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => { root.render(<DialogView pending={{ spec, done }} />); });
  cleanups.push(() => { act(() => root.unmount()); host.remove(); });
  return host;
}

const focused = () => (document.activeElement as HTMLElement | null)?.textContent;

describe("where a dialog starts", () => {
  it("starts on Cancel for a destructive question, so a stray Enter cannot confirm it", async () => {
    await open({ title: "Delete pod", message: "Delete pod web-1?", confirmLabel: "Delete", danger: true });
    expect(focused()).toBe("Cancel");
  });

  it("starts on the confirm button for an ordinary question", async () => {
    await open({ title: "Cordon node", message: "Cordon n1?", confirmLabel: "Cordon" });
    expect(focused()).toBe("Cordon");
  });

  it("starts on the number field for a number question, destructive or not", async () => {
    await open({ title: "Scale", message: "Scale web?", danger: true, number: { label: "Replicas", initial: 3, min: 0, max: 10 } });
    expect((document.activeElement as HTMLElement).tagName).toBe("INPUT");
  });

  it("still confirms a destructive question when the confirm button is chosen", async () => {
    const answers: (number | boolean | null)[] = [];
    const host = await open({ title: "Delete pod", message: "Delete pod web-1?", confirmLabel: "Delete", danger: true }, (a) => answers.push(a));
    const confirm = [...host.querySelectorAll("button")].find((b) => b.textContent === "Delete")!;
    await act(async () => { confirm.click(); });
    expect(answers).toEqual([true]);
  });
});
