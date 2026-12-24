import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const pair = (n: string) => ({
  access_token: `a-${n}`, refresh_token: `r-${n}`, token_type: "Bearer", expires_in: 900,
  user: { id: 1, username: "admin", role: "admin", disabled: false },
});
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function stubStorage() {
  const m = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  });
}

describe("api client", () => {
  beforeEach(() => { vi.resetModules(); stubStorage(); });
  afterEach(() => vi.unstubAllGlobals());

  it("retries once with a refreshed token after a 401", async () => {
    const { api, session } = await import("./client");
    localStorage.setItem("pi-controller.refresh", "r-0");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json({ message: "expired" }, 401))
      .mockResolvedValueOnce(json(pair("1")))
      .mockResolvedValueOnce(json({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(api.get("/nodes")).resolves.toEqual({ ok: true });
    expect(fetchMock.mock.calls[1][0]).toContain("/auth/refresh");
    expect(session.token).toBe("a-1");
    expect(localStorage.getItem("pi-controller.refresh")).toBe("r-1");
  });

  it("does not restore a session when a refresh finishes after logout", async () => {
    const { refreshSession, session } = await import("./client");
    localStorage.setItem("pi-controller.refresh", "r-0");
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    vi.stubGlobal("fetch", vi.fn(async () => { await gate; return json(pair("late")); }));

    const pending = refreshSession();
    session.clear(); // user logs out while the refresh is in flight
    release();

    await expect(pending).resolves.toBeNull();
    expect(session.token).toBeNull();
    expect(localStorage.getItem("pi-controller.refresh")).toBeNull();
  });

  it.each([
    ["the network is down", () => { throw new TypeError("Failed to fetch"); }],
    ["the controller is rate limiting", () => json({ message: "slow down" }, 429)],
    ["the controller errors", () => json({ message: "boom" }, 500)],
    ["a proxy answers while the controller restarts", () => json({ message: "bad gateway" }, 502)],
  ])("keeps the session when a refresh fails because %s", async (_name, answer) => {
    const { refreshSession, session } = await import("./client");
    localStorage.setItem("pi-controller.refresh", "r-0");
    vi.stubGlobal("fetch", vi.fn(async () => answer()));

    await expect(refreshSession()).resolves.toBeNull();
    expect(localStorage.getItem("pi-controller.refresh")).toBe("r-0");
    expect(session.retrying).toBe(true);
  });

  it.each([401, 400])("ends the session when the controller refuses the refresh token with %i", async (status) => {
    const { refreshSession, session } = await import("./client");
    localStorage.setItem("pi-controller.refresh", "r-0");
    vi.stubGlobal("fetch", vi.fn(async () => json({ message: "invalid refresh token" }, status)));

    await expect(refreshSession()).resolves.toBeNull();
    expect(localStorage.getItem("pi-controller.refresh")).toBeNull();
    expect(session.retrying).toBe(false);
  });

  it("does not sign the user out when a call cannot refresh because the controller is unreachable", async () => {
    const { api, session } = await import("./client");
    localStorage.setItem("pi-controller.refresh", "r-0");
    const lost = vi.fn();
    session.onLost(lost);
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(json({ message: "expired" }, 401))
      .mockRejectedValueOnce(new TypeError("Failed to fetch")));

    await expect(api.get("/nodes")).rejects.toMatchObject({ status: 503 });
    expect(lost).not.toHaveBeenCalled();
    expect(localStorage.getItem("pi-controller.refresh")).toBe("r-0");
  });

  it("stops retrying when the refresh token is removed, as when another tab signs out", async () => {
    const { refreshSession, session } = await import("./client");
    localStorage.setItem("pi-controller.refresh", "r-0");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    await expect(refreshSession()).resolves.toBeNull();
    expect(session.retrying).toBe(true);

    localStorage.removeItem("pi-controller.refresh"); // the other tab signed out
    await expect(refreshSession()).resolves.toBeNull();
    expect(session.retrying).toBe(false);
  });

  it("a refused refresh runs the same sign-out as any lost session", async () => {
    const { refreshSession, session } = await import("./client");
    localStorage.setItem("pi-controller.refresh", "r-0");
    const lost = vi.fn();
    session.onLost(lost);
    vi.stubGlobal("fetch", vi.fn(async () => json({ message: "invalid refresh token" }, 401)));
    await refreshSession();
    expect(lost).toHaveBeenCalledTimes(1);
  });

  it("an unreachable controller does not run the sign-out", async () => {
    const { refreshSession, session } = await import("./client");
    localStorage.setItem("pi-controller.refresh", "r-0");
    const lost = vi.fn();
    session.onLost(lost);
    vi.stubGlobal("fetch", vi.fn(async () => json({ message: "boom" }, 503)));
    await refreshSession();
    expect(lost).not.toHaveBeenCalled();
  });

  describe("sign-out in another tab", () => {
    async function watch() {
      const { onSignedOutElsewhere } = await import("./client");
      let handler: (e: Partial<StorageEvent>) => void = () => {};
      vi.stubGlobal("window", {
        addEventListener: (_: string, fn: typeof handler) => { handler = fn; },
        removeEventListener: vi.fn(),
      });
      const signedOut = vi.fn();
      const stop = onSignedOutElsewhere(signedOut);
      return { handler: (e: Partial<StorageEvent>) => handler(e), signedOut, stop };
    }

    it("signs this tab out when the refresh token is removed", async () => {
      const w = await watch();
      w.handler({ key: "pi-controller.refresh", newValue: null });
      expect(w.signedOut).toHaveBeenCalledTimes(1);
    });

    it("also when all storage is cleared", async () => {
      const w = await watch();
      w.handler({ key: null, newValue: null });
      expect(w.signedOut).toHaveBeenCalledTimes(1);
    });

    it("does not sign this tab out when another tab refreshes and the token is replaced", async () => {
      const w = await watch();
      localStorage.setItem("pi-controller.refresh", "r-new"); // what the other tab just saved
      w.handler({ key: "pi-controller.refresh", newValue: "r-new" });
      w.handler({ key: "something-else", newValue: null });
      expect(w.signedOut).not.toHaveBeenCalled();
    });
  });

  it("surfaces the backend message on errors", async () => {
    const { api } = await import("./client");
    vi.stubGlobal("fetch", vi.fn(async () => json({ error: "Bad Request", message: "name is required" }, 400)));
    await expect(api.post("/clusters", {})).rejects.toMatchObject({ status: 400, message: "name is required" });
  });

  it("returns plain-text bodies and reports errors from them", async () => {
    const { api, ApiError } = await import("./client");
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(new Response("line 1\nline 2\n", { status: 200 }))
      .mockResolvedValueOnce(json({ message: "pod not found" }, 404)));
    await expect(api.text("/clusters/1/k8s/pods/a/b/logs")).resolves.toBe("line 1\nline 2\n");
    await expect(api.text("/clusters/1/k8s/pods/a/c/logs")).rejects.toEqual(new ApiError(404, "pod not found"));
  });
});
