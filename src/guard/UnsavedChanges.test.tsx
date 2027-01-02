// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { Link, RouterProvider, createMemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { UnsavedGuard, UnsavedScope, hasUnsavedEdits } from "./UnsavedChanges";
import { noteSaved } from "./saved";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Form() {
  const [v, setV] = useState("");
  return <UnsavedScope><input aria-label="Address" value={v} onChange={(e) => setV(e.target.value)} /></UnsavedScope>;
}
const Page = ({ name }: { name: string }) => (
  <div><UnsavedGuard /><p>page {name}</p><Link to="/a">to a</Link><Link to="/b">to b</Link>{name === "a" && <Form />}</div>
);

const cleanups: (() => void)[] = [];
afterEach(() => { cleanups.splice(0).forEach((f) => f()); });

async function open() {
  const router = createMemoryRouter([{ path: "/a", element: <Page name="a" /> }, { path: "/b", element: <Page name="b" /> }], { initialEntries: ["/a"] });
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => { root.render(<RouterProvider router={router} />); });
  cleanups.push(() => { act(() => root.unmount()); host.remove(); });
  return { host, router };
}
async function typeIn(host: HTMLElement, value: string) {
  const el = host.querySelector("input")!;
  await act(async () => {
    el.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const click = (host: HTMLElement, text: string) => act(async () => { ([...host.querySelectorAll("a,button")].find((e) => e.textContent === text) as HTMLElement).click(); });
const dialog = (host: HTMLElement) => host.querySelector('[role="alertdialog"]');

describe("unsaved changes guard", () => {
  it("lets the person leave at once when nothing was typed", async () => {
    const { host, router } = await open();
    await click(host, "to b");
    expect(router.state.location.pathname).toBe("/b");
    expect(dialog(host)).toBeNull();
  });

  it("asks in the app's own dialog, and Stay keeps the page and the text", async () => {
    const { host, router } = await open();
    await typeIn(host, "192.0.2.9");
    expect(hasUnsavedEdits()).toBe(true);
    await click(host, "to b");
    expect(dialog(host)?.getAttribute("aria-label")).toBe("Leave without saving?");
    expect(router.state.location.pathname).toBe("/a");
    await click(host, "Stay and keep editing");
    expect(dialog(host)).toBeNull();
    expect(router.state.location.pathname).toBe("/a");
    expect(host.querySelector("input")!.value).toBe("192.0.2.9");
  });

  it("leaves when the person chooses to, and the back button is held too", async () => {
    const { host, router } = await open();
    await typeIn(host, "x");
    await click(host, "to b");
    await click(host, "Leave without saving");
    expect(router.state.location.pathname).toBe("/b");
    expect(hasUnsavedEdits()).toBe(false); // the form is gone with the page

    await click(host, "to a");
    await typeIn(host, "y");
    await act(async () => { await router.navigate(-1); });
    expect(dialog(host)).not.toBeNull();
    expect(router.state.location.pathname).toBe("/a");
  });

  it("Escape means stay", async () => {
    const { host, router } = await open();
    await typeIn(host, "x");
    await click(host, "to b");
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    expect(dialog(host)).toBeNull();
    expect(router.state.location.pathname).toBe("/a");
  });

  it("does not ask after a change was saved", async () => {
    const { host, router } = await open();
    await typeIn(host, "192.0.2.9");
    act(() => noteSaved());
    expect(hasUnsavedEdits()).toBe(false);
    await click(host, "to b");
    expect(router.state.location.pathname).toBe("/b");
  });

  it("warns before a reload or closing the tab only while there are unsaved edits", async () => {
    const { host } = await open();
    const ev = () => { const e = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; };
    expect(ev()).toBe(false);
    await typeIn(host, "x");
    expect(ev()).toBe(true);
  });
});
