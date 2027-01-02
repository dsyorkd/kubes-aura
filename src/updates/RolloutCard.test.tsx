// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { RolloutCard } from "./RolloutCard";
import type { NodeProgress, Rollout } from "./types";

const calls: string[] = [];
vi.mock("@/api/client", async (orig) => {
  const real = await orig<typeof import("@/api/client")>();
  return { ...real, api: { ...real.api, post: (path: string, body?: unknown) => { calls.push(`${path} ${JSON.stringify(body ?? {})}`); return Promise.resolve({}); }, get: () => Promise.resolve([]) } };
});
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const step = (node: string) => ({ node, packages: true, k3s: false, reboot: false, skip_kernel: false, irreversible: false, no_restore_point: false, needs_ask: null, no_rollback: null, reason: "" });
const n = (node: string, extra: Partial<NodeProgress> = {}): NodeProgress => ({ step: step(node), phase: 0, ...extra });
const rollout = (status: Rollout["status"], nodes: NodeProgress[], cursor = 0): Rollout => ({ id: "ro-1", status, cluster: "home", nodes, cursor });

async function mount(r: Rollout) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => { root.render(<QueryClientProvider client={qc}><RolloutCard r={r} canChange /></QueryClientProvider>); });
  return { host, done: async () => { await act(async () => root.unmount()); host.remove(); } };
}
const button = (host: HTMLElement, text: string) => [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === text) as HTMLButtonElement;
const bar = (host: HTMLElement, label: string) => host.querySelector(`[role="progressbar"][aria-label="${label}"]`);

describe("the update card with its progress bars", () => {
  const running = rollout("running", [n("pi5-core", { phase: 11, changed: true }), n("pi4-lab", { phase: 5, in_flight: "packages" }), n("zero-sensor"), n("k3s-01")], 1);

  it("shows the whole update and each node, with counts by state", async () => {
    const { host, done } = await mount(running);
    expect(bar(host, "The whole update")!.getAttribute("aria-valuenow")).toBe("36"); // (1 + 5/11) / 4 of the steps
    expect(host.textContent).toContain("1 of 4 nodes finished");
    const counts = [...host.querySelectorAll('[aria-label="Nodes by state"] li')].map((l) => l.textContent);
    expect(counts).toEqual(["1 done", "1 updating", "0 failed", "2 waiting"]);
    expect(bar(host, "pi5-core progress")!.getAttribute("aria-valuenow")).toBe("100");
    expect(bar(host, "pi4-lab progress")!.getAttribute("aria-valuenow")).toBe("45");
    expect(bar(host, "pi4-lab progress")!.firstElementChild!.className).toContain("bg-cyan-400");
    expect(bar(host, "zero-sensor progress")!.getAttribute("aria-valuenow")).toBe("0");
    await done();
  });

  it("does not put a bare word the browser test waits for on the page before it is true", async () => {
    // updates.mjs waits for the text "Done", "Stopped" and "Rolled back" on their own; the counts must not read like those.
    const { host, done } = await mount(rollout("running", [n("a"), n("b")]));
    const texts = [...host.querySelectorAll("*")].filter((e) => e.children.length === 0).map((e) => e.textContent?.trim());
    for (const word of ["Done", "Stopped", "Rolled back", "Paused", "Finished"]) expect(texts).not.toContain(word);
    await done();
  });

  it("turns red when a node failed, and the controls are still there: pause and stop ask first", async () => {
    calls.length = 0;
    const failed = rollout("running", [n("a", { phase: 11 }), n("b", { phase: 4, err: "etcd down" })], 1);
    const { host, done } = await mount(failed);
    expect(bar(host, "The whole update")!.firstElementChild!.className).toContain("bg-rose-400");
    expect(host.textContent).toContain("Stopped: etcd down");
    await act(async () => { button(host, "Pause after this node").click(); });
    expect(calls[0]).toBe("/updates/rollouts/ro-1/pause {}");
    await act(async () => { button(host, "Stop the update").click(); });
    expect(host.querySelector('[role="alertdialog"]')).not.toBeNull();
    expect(calls).toHaveLength(1); // nothing stopped by the first click
    await act(async () => { host.querySelector('[role="alertdialog"]')!.querySelectorAll("button")[0].click(); });
    expect(calls).toContain("/updates/rollouts/ro-1/abort {}");
    await done();
  });

  it("a paused update still resumes, and a finished node can still be rolled back after a confirmation", async () => {
    calls.length = 0;
    const paused = rollout("paused", [n("a", { phase: 11, changed: true }), n("b")], 1);
    const { host, done } = await mount(paused);
    await act(async () => { button(host, "Resume").click(); });
    expect(calls[0]).toBe("/updates/rollouts/ro-1/resume {}");
    await act(async () => { button(host, "Roll back").click(); });
    expect(host.querySelector('[role="alertdialog"]')!.textContent).toContain("Roll a back");
    await act(async () => { host.querySelector('[role="alertdialog"]')!.querySelectorAll("button")[0].click(); });
    expect(calls).toContain('/updates/rollouts/ro-1/rollback {"node":"a","confirm":false}');
    await done();
  });

  it("shows skipped, rolled back and rolling back nodes apart, and a stopped or mixed update is amber, not green", async () => {
    const mixed = rollout("done", [n("a", { phase: 11, changed: true }), n("b", { skipped: true }), n("c", { phase: 11, changed: true, rolled_back: true }), n("d", { phase: 11, changed: true, rollback_active: true })], 4);
    const { host, done } = await mount(mixed);
    expect(host.textContent).toContain("1 of 4 nodes finished");
    expect(bar(host, "The whole update")!.getAttribute("aria-valuenow")).toBe("25");
    expect(bar(host, "The whole update")!.firstElementChild!.className).toContain("bg-amber-400");
    const counts = [...host.querySelectorAll('[aria-label="Nodes by state"] li')].map((l) => l.textContent);
    expect(counts).toEqual(["1 done", "0 updating", "0 failed", "0 waiting", "1 rolling back", "1 rolled back", "1 skipped"]);
    expect(bar(host, "b progress")!.getAttribute("aria-valuenow")).toBe("0");
    expect(bar(host, "d progress")!.firstElementChild!.className).toContain("bg-amber-400");
    await done();
    const stopped = await mount(rollout("aborted", [n("a", { phase: 11, changed: true }), n("b", { phase: 4 }), n("c")], 1));
    expect(bar(stopped.host, "The whole update")!.firstElementChild!.className).toContain("bg-amber-400");
    expect(stopped.host.textContent).toContain("1 of 3 nodes finished, update stopped");
    await stopped.done();
    const ok = await mount(rollout("done", [n("a", { phase: 11, changed: true }), n("b", { phase: 11, changed: true, released: true })], 2));
    expect(bar(ok.host, "The whole update")!.firstElementChild!.className).toContain("bg-emerald-400");
    await ok.done();
  });
});
