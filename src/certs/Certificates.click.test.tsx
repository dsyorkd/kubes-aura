// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import Certificates from "@/pages/Certificates";

const posts: string[] = [];
const requests: Record<string, unknown>[] = [
  { id: "r1", label: "pi-03 UI", names: ["pi-03.lan"], ips: null, usage: "server", state: "pending", created_at: "2027-01-02T07:00:00Z" },
  { id: "r2", label: "grafana", names: ["g.lan"], ips: null, usage: "server", state: "approved", created_at: "2027-01-01T07:00:00Z" },
  { id: "r3", label: "old", names: ["x.lan"], ips: null, usage: "both", state: "denied", created_at: "2026-12-30T07:00:00Z" },
];
const at = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
const issued = { warn_days: 30, certificates: [
  { id: "a", label: "Grafana", names: ["g.lan"], serial: "1", not_after: at(333.5), days_left: 333 },
  { id: "b", label: "Proxmox", names: ["p.lan"], serial: "2", not_after: at(18.5), days_left: 18 },
  { id: "c", label: "TrueNAS", names: ["t.lan"], serial: "3", not_after: at(-3.5), days_left: -3 },
  { id: "d", label: "Pi-hole", names: ["h.lan"], serial: "4", not_after: new Date(Date.now() - 3_600_000).toISOString(), days_left: 0 }, // ran out an hour ago, so the controller says 0
] };
vi.mock("@/auth/AuthContext", () => ({ useAuth: () => ({ can: () => true }) }));
vi.mock("@/api/client", async (orig) => {
  const real = await orig<typeof import("@/api/client")>();
  return { ...real, api: { ...real.api,
    get: (path: string) => Promise.resolve(path === "/ca" ? { exists: true, fingerprint: "AB:CD" } : path === "/ca/requests" ? { requests: requests.map((r) => ({ ...r })) } : path === "/ca/issued" ? issued : {}),
    post: (path: string) => { posts.push(path); return Promise.resolve({}); } } };
});
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function mount() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => { root.render(<QueryClientProvider client={qc}><Certificates /></QueryClientProvider>); });
  for (let i = 0; i < 40 && !host.textContent?.includes("Certificate requests"); i++) await act(async () => { await new Promise((r) => setTimeout(r, 25)); });
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); }); // the issued list arrives on its own request
  return { qc, host, done: async () => { await act(async () => root.unmount()); host.remove(); } };
}
const button = (host: HTMLElement, text: string) => [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === text) as HTMLButtonElement;

describe("Certificates page, in a browser", () => {
  it("shows what is waiting, expiring and expired, and a bar of days left per certificate", async () => {
    const { host, done } = await mount();
    const glance = host.querySelector('[aria-label="Certificates at a glance"]')!.textContent!;
    expect(glance).toContain("Waiting for you1");
    expect(glance).toContain("Certificates4");
    expect(glance).toContain("Expiring soon1");
    expect(glance).toContain("Expired2"); // TrueNAS, and Pi-hole that ran out an hour ago
    const bars = [...host.querySelectorAll('[role="progressbar"]')].filter((b) => b.getAttribute("aria-label")?.startsWith("Days left"));
    expect(bars).toHaveLength(4);
    const pihole = host.textContent!.match(/Pi-hole\s*(expired|\d+ days? left|less than a day left)/)?.[1];
    expect(pihole).toBe("expired");
    const proxmox = bars.find((b) => b.getAttribute("aria-label")?.includes("Proxmox"))!;
    expect(proxmox.getAttribute("aria-valuenow")).toBe("5"); // 18 of 365 days
    expect(proxmox.firstElementChild!.className).toContain("bg-amber-400");
    expect(bars.find((b) => b.getAttribute("aria-label")?.includes("TrueNAS"))!.getAttribute("aria-valuenow")).toBe("0");
    expect(bars.find((b) => b.getAttribute("aria-label")?.includes("TrueNAS"))!.firstElementChild!.className).toContain("bg-rose-400");
    await done();
  });

  it("Approve asks first, naming the request and what it is for; Deny acts at once", async () => {
    posts.length = 0;
    const { host, done } = await mount();
    await act(async () => { button(host, "Approve").click(); });
    expect(posts).toEqual([]); // nothing is signed by the first click
    const box = host.querySelector('[role="alertdialog"]')!.textContent!;
    expect(box).toContain("pi-03 UI");
    expect(box).toContain("pi-03.lan");
    await act(async () => { button(host, "Approve certificate").click(); });
    await act(async () => { button(host, "Deny").click(); });
    expect(posts).toContain("/ca/requests/r1/approve");
    expect(posts).toContain("/ca/requests/r1/deny");
    expect([...host.querySelectorAll("button")].filter((b) => b.textContent === "Approve")).toHaveLength(1); // only the waiting one has it
    await done();
  });

  it("the state buttons narrow the list, with a count each, and waiting requests come first", async () => {
    const { host, done } = await mount();
    const list = () => [...host.querySelectorAll("li")].map((l) => l.textContent ?? "").filter((t) => t.includes("Wants a"));
    expect(list()[0]).toContain("pi-03 UI");
    expect(list()).toHaveLength(3);
    expect(button(host, "Approved (1)")).toBeTruthy();
    await act(async () => { button(host, "Denied (1)").click(); });
    expect(list()).toHaveLength(1);
    expect(list()[0]).toContain("old");
    expect(button(host, "Denied (1)").getAttribute("aria-pressed")).toBe("true");
    await act(async () => { button(host, "All (3)").click(); });
    expect(list()).toHaveLength(3);
    await done();
  });

  it("a request that arrives while the confirmation is open cannot change which one is approved", async () => {
    posts.length = 0;
    const before = requests.length;
    const { qc, host, done } = await mount();
    await act(async () => { button(host, "Approve").click(); }); // the first waiting one, pi-03 UI
    // Someone else's request arrives, older than everything, so any position-based choice would now point at it.
    requests.unshift({ id: "r0", label: "intruder", names: ["evil.lan"], ips: null, usage: "server", state: "pending", created_at: "2026-01-01T00:00:00Z" });
    await act(async () => { await qc.invalidateQueries({ queryKey: ["ca", "requests"] }); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(host.textContent).toContain("intruder"); // it is on the page
    expect(host.querySelector('[role="alertdialog"]')!.textContent).toContain("pi-03 UI");
    await act(async () => { button(host, "Approve certificate").click(); });
    expect(posts).toEqual(["/ca/requests/r1/approve"]);
    requests.shift();
    expect(requests).toHaveLength(before);
    await done();
  });

  it("Cancel on the confirmation approves nothing", async () => {
    posts.length = 0;
    const { host, done } = await mount();
    await act(async () => { button(host, "Approve").click(); });
    await act(async () => { button(host, "Cancel").click(); });
    expect(host.querySelector('[role="alertdialog"]')).toBeNull();
    expect(posts).toEqual([]);
    await done();
  });
});
