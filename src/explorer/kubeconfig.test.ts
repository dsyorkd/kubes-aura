import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("installKubeconfig (desktop app bridge)", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("refuses in a plain browser", async () => {
    vi.stubGlobal("window", {});
    const { installKubeconfig, desktopBridge } = await import("./hooks");
    expect(desktopBridge()).toBeUndefined();
    await expect(installKubeconfig(1, "lab")).rejects.toThrow(/desktop app/);
  });

  it("hands the fetched kubeconfig to the app and reports the context", async () => {
    const install = vi.fn().mockResolvedValue({ ok: true, context: "pi-lab", file: "/home/u/.kube/config" });
    vi.stubGlobal("window", { piDesktop: { installKubeconfig: install } });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("apiVersion: v1", { status: 200 })));
    const { installKubeconfig } = await import("./hooks");
    const note = await installKubeconfig(1, "lab");
    expect(install).toHaveBeenCalledWith("lab", "apiVersion: v1");
    expect(note).toContain("pi-lab");
  });

  it("returns null when the user cancels", async () => {
    vi.stubGlobal("window", { piDesktop: { installKubeconfig: vi.fn().mockResolvedValue({ ok: false, cancelled: true }) } });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("x", { status: 200 })));
    const { installKubeconfig } = await import("./hooks");
    expect(await installKubeconfig(1, "lab")).toBeNull();
  });
});
