// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider, createMemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnsavedGuard } from "@/guard/UnsavedChanges";
import NodeDetail from "./NodeDetail";

const requested: string[] = [];
let role = "admin";
vi.mock("@/auth/AuthContext", () => ({
  useAuth: () => ({ can: (min: string) => ({ viewer: 0, operator: 1, admin: 2 }[role]! >= ({ viewer: 0, operator: 1, admin: 2 }[min] ?? 9)) }),
}));
const node = { id: 5, name: "pi5-core", status: "ready", ip_address: "192.0.2.15", mac_address: "", role: "master", model: "Raspberry Pi 5", architecture: "arm64", cpu_cores: 4, memory: 8e9, os_version: "", kernel_version: "", kube_version: "", last_seen: new Date().toISOString(), agent_state: "healthy" };
vi.mock("@/api/client", async (orig) => {
  const real = await orig<typeof import("@/api/client")>();
  return { ...real, api: { ...real.api,
    get: (path: string) => {
      requested.push(path);
      if (path === "/nodes/5") return Promise.resolve(node);
      if (path === "/nodes/5/system") return Promise.resolve({ collected_at: new Date().toISOString(), inventory: { os_name: "Debian 13", hostname: "pi5-core", architecture: "arm64", package_manager: "apt", block_devices: [], mounts: [], services: [], updates: [], init_system: "systemd" } });
      if (path === "/nodes/5/system/hosts") return Promise.resolve({ known: true, can_change: true, hostname: "pi5-core", entries: [] });
      if (path.includes("/gpio")) return Promise.resolve({ devices: [] });
      if (path.includes("/metrics/history")) return Promise.resolve({ since: new Date().toISOString(), interval_seconds: 60, series: {} });
      if (path === "/observe/sources") return Promise.resolve({ netdata_url: "" });
      return Promise.reject(new Error("not part of this test"));
    },
    post: () => Promise.resolve({}) } };
});
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function open(url: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([
    { path: "/nodes/:id", element: <><UnsavedGuard /><NodeDetail /></> },
    { path: "/nodes/:id/:tab", element: <><UnsavedGuard /><NodeDetail /></> },
    { path: "/nodes", element: <p>the node list</p> },
  ], { initialEntries: [url] });
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => { root.render(<QueryClientProvider client={qc}><RouterProvider router={router} /></QueryClientProvider>); });
  await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
  return { host, router, done: async () => { await act(async () => root.unmount()); host.remove(); } };
}
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 40)); });
// Wait until a condition holds (the inventory arrives after a render or two), rather than for a fixed time.
async function until(ok: () => boolean) {
  for (let i = 0; i < 100 && !ok(); i++) await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
}
const tabs = (host: HTMLElement) => [...host.querySelectorAll('nav[aria-label="Node sections"] a')].map((a) => a.textContent);
const current = (host: HTMLElement) => host.querySelector('nav[aria-label="Node sections"] a[aria-current="page"]')?.textContent;

describe("node page tabs", () => {
  beforeEach(() => { requested.length = 0; role = "admin"; });

  it("opens the Overview at the node's own address, with the operating system card here and only here", async () => {
    const { host, done } = await open("/nodes/5");
    expect(tabs(host)).toEqual(["Overview", "Software", "Storage", "Network", "Security", "Hardware"]);
    expect(current(host)).toBe("Overview");
    expect(host.textContent).toContain("Details");
    expect(host.textContent).toContain("GPIO");
    await until(() => host.textContent!.includes("Debian 13"));
    expect(host.textContent).toContain("Debian 13"); // the card that used to sit on top of every system tab
    await act(async () => { ([...host.querySelectorAll('nav[aria-label="Node sections"] a')].find((a) => a.textContent === "Storage") as HTMLElement).click(); });
    await until(() => !!host.querySelector('nav[aria-label="System sections"]'));
    expect(host.textContent).not.toContain("Operating system"); // not repeated on a system tab
    await done();
  });

  it("opens the tab and the section an address names, so a link or a reload lands on the same view", async () => {
    const { host, done } = await open("/nodes/5/storage?s=Memory");
    expect(current(host)).toBe("Storage");
    await until(() => !!host.querySelector('nav[aria-label="System sections"]'));
    const sections = [...host.querySelectorAll('nav[aria-label="System sections"] button')];
    expect(sections.map((b) => b.textContent)).toEqual(["Storage", "Memory"]);
    expect(sections.find((b) => b.getAttribute("aria-current") === "true")?.textContent).toBe("Memory");
    expect(requested).toContain("/nodes/5/system");
    expect(host.textContent).not.toContain("GPIO"); // the Overview's cards are not here
    expect(host.textContent).not.toContain("Operating system");
    await done();
  });

  it("clicking a tab changes the address, and a section is in the address too", async () => {
    const { host, router, done } = await open("/nodes/5");
    await act(async () => { ([...host.querySelectorAll('nav[aria-label="Node sections"] a')].find((a) => a.textContent === "Network") as HTMLElement).click(); });
    await until(() => !!host.querySelector('nav[aria-label="System sections"]'));
    expect(router.state.location.pathname).toBe("/nodes/5/network");
    expect(requested).toContain("/nodes/5/system");
    await act(async () => { ([...host.querySelectorAll('nav[aria-label="System sections"] button')].find((b) => b.textContent === "Names") as HTMLElement).click(); });
    await settle();
    expect(router.state.location.pathname + router.state.location.search).toBe("/nodes/5/network?s=Names");
    await act(async () => { ([...host.querySelectorAll('nav[aria-label="Node sections"] a')].find((a) => a.textContent === "Overview") as HTMLElement).click(); });
    await settle();
    expect(router.state.location.pathname).toBe("/nodes/5");
    expect(host.textContent).toContain("GPIO");
    await done();
  });

  it("sends an address for a tab that does not exist, or that this person may not open, to the Overview", async () => {
    const a = await open("/nodes/5/system");
    expect(a.router.state.location.pathname).toBe("/nodes/5");
    await a.done();
    role = "operator";
    const b = await open("/nodes/5/security");
    expect(b.router.state.location.pathname).toBe("/nodes/5");
    expect(tabs(b.host)).toEqual(["Overview", "Software", "Storage", "Network", "Hardware"]);
    await b.done();
    role = "viewer";
    requested.length = 0; // what the admin and the operator read above does not count
    const c = await open("/nodes/5/storage");
    expect(c.router.state.location.pathname).toBe("/nodes/5");
    expect(tabs(c.host)).toEqual([]); // a viewer has no tabs, as before
    expect(requested).not.toContain("/nodes/5/system");
    await c.done();
  });

  it("asks before a tab or a section is left with a form half filled in, and not once it is saved", async () => {
    const { host, router, done } = await open("/nodes/5/network?s=Names");
    await until(() => !!host.querySelector('input[aria-label="Address"], [aria-label="Address"]'));
    const field = host.querySelector('[aria-label="Address"]') as HTMLInputElement;
    await act(async () => {
      field.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, "192.0.2.77");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { ([...host.querySelectorAll('nav[aria-label="System sections"] button')].find((b) => b.textContent === "Firewall") as HTMLElement).click(); });
    expect(host.querySelector('[role="alertdialog"]')?.getAttribute("aria-label")).toBe("Leave without saving?");
    expect(router.state.location.search).toBe("?s=Names");
    await act(async () => { ([...host.querySelectorAll('[role="alertdialog"] button')].find((b) => b.textContent === "Stay and keep editing") as HTMLElement).click(); });
    expect((host.querySelector('[aria-label="Address"]') as HTMLInputElement).value).toBe("192.0.2.77");
    await act(async () => { ([...host.querySelectorAll('nav[aria-label="Node sections"] a')].find((a) => a.textContent === "Overview") as HTMLElement).click(); });
    expect(host.querySelector('[role="alertdialog"]')).not.toBeNull();
    expect(router.state.location.pathname).toBe("/nodes/5/network");
    await act(async () => { ([...host.querySelectorAll('[role="alertdialog"] button')].find((b) => b.textContent === "Leave without saving") as HTMLElement).click(); });
    await settle();
    expect(router.state.location.pathname).toBe("/nodes/5");
    await done();
  });
});
