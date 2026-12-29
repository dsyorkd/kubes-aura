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

  it("signing out ends the session on the controller before the local copy goes", async () => {
    const { logoutOnServer, session } = await import("./client");
    localStorage.setItem("pi-controller.refresh", "r-0");
    session.set(pair("1") as never);
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    const done = logoutOnServer();
    session.clear(); // the UI clears right after starting it
    await expect(done).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/auth/logout");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer a-1");
  });

  it("signing out with an expired access token refreshes once, then logs out with the fresh one", async () => {
    const { logoutOnServer } = await import("./client");
    localStorage.setItem("pi-controller.refresh", "r-0");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json(pair("2"))) // no access token held (page just reloaded): goes straight to refresh
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(logoutOnServer()).resolves.toBe(true);
    const calls = fetchMock.mock.calls as unknown as [string, RequestInit][];
    expect(calls[0][0]).toContain("/auth/refresh");
    expect(calls[1][0]).toContain("/auth/logout");
    expect((calls[1][1].headers as Record<string, string>).Authorization).toBe("Bearer a-2");
  });

  it("a sign-in waits for a logout that is still in flight, so the logout cannot end the new session", async () => {
    const { logoutOnServer, login, session } = await import("./client");
    session.set(pair("1") as never);
    let finishLogout!: () => void;
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn((url: string) => {
      calls.push(url);
      if (url.includes("/auth/logout")) return new Promise<Response>((r) => { finishLogout = () => r(new Response(null, { status: 204 })); });
      return Promise.resolve(json(pair("2")));
    }));

    const loggedOut = logoutOnServer();
    const loggedIn = login("admin", "pw"); // the user signs in again straight away
    await new Promise((r) => setTimeout(r, 20));
    expect(calls.filter((u) => u.includes("/auth/login"))).toHaveLength(0); // held back

    finishLogout();
    await expect(loggedOut).resolves.toBe(true);
    await expect(loggedIn).resolves.toMatchObject({ username: "admin" });
    expect(calls.findIndex((u) => u.includes("/auth/logout"))).toBeLessThan(calls.findIndex((u) => u.includes("/auth/login")));
  });

  it("a logout that never answers gives up after the timeout, so sign-in is not held up for good", async () => {
    vi.useFakeTimers();
    try {
      const { logoutOnServer, login, session, LOGOUT_TIMEOUT_MS } = await import("./client");
      session.set(pair("1") as never);
      vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
        if (url.includes("/auth/logout")) {
          return new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))));
        }
        return Promise.resolve(json(pair("2")));
      }));

      const loggedOut = logoutOnServer();
      const loggedIn = login("admin", "pw");
      await vi.advanceTimersByTimeAsync(LOGOUT_TIMEOUT_MS - 1);
      let signedIn = false;
      void loggedIn.then(() => { signedIn = true; });
      await vi.advanceTimersByTimeAsync(0);
      expect(signedIn).toBe(false);

      await vi.advanceTimersByTimeAsync(2);
      await expect(loggedOut).resolves.toBe(false);
      await expect(loggedIn).resolves.toMatchObject({ username: "admin" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("still reports failure, without throwing, when the controller cannot be reached at sign-out", async () => {
    const { logoutOnServer, session } = await import("./client");
    session.set(pair("1") as never);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    await expect(logoutOnServer()).resolves.toBe(false);
  });

  it("a new sign-in clears the warning that the last sign-out could not reach the controller", async () => {
    const { session, signOutNotice } = await import("./client");
    signOutNotice.set(true);
    expect(signOutNotice.shown).toBe(true);
    session.set(pair("1") as never);
    expect(signOutNotice.shown).toBe(false);
  });

  it("saving a session drops the legacy refresh key", async () => {
    const { session } = await import("./client");
    localStorage.setItem("kubes-aura.refresh", "old");
    session.set(pair("1") as never);
    expect(localStorage.getItem("kubes-aura.refresh")).toBeNull();
    expect(localStorage.getItem("pi-controller.refresh")).toBe("r-1");
  });

  it("surfaces the backend message on errors", async () => {
    const { api } = await import("./client");
    vi.stubGlobal("fetch", vi.fn(async () => json({ error: "Bad Request", message: "name is required" }, 400)));
    await expect(api.post("/clusters", {})).rejects.toMatchObject({ status: 400, message: "name is required" });
  });

  it("tells a request that waits for the person's confirmation from other conflicts", async () => {
    const { api } = await import("./client");
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(json({ error: "conflict", message: "rollout 7 may still need it", needs_confirm: true }, 409))
      .mockResolvedValueOnce(json({ error: "conflict", message: "busy" }, 409)));
    await expect(api.del("/x")).rejects.toMatchObject({ status: 409, needsConfirm: true });
    await expect(api.del("/x")).rejects.toMatchObject({ status: 409, needsConfirm: undefined });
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

describe("api client with the refresh token in a cookie", () => {
  beforeEach(() => { vi.resetModules(); stubStorage(); });
  afterEach(() => vi.unstubAllGlobals());
  const cookiePair = (n: string) => ({ ...pair(n), refresh_token: undefined });

  it("keeps no refresh token where a script can read it, only a marker", async () => {
    const { login, session } = await import("./client");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json(cookiePair("1"))));
    await login("admin", "pw");
    expect(session.token).toBe("a-1");
    expect(session.refreshToken).toBeNull();
    expect(session.signedIn).toBe(true);
    expect(localStorage.getItem("pi-controller.refresh")).toBeNull();
  });

  it("marks every request as the web page, and refreshes with an empty body so the cookie is used", async () => {
    const { api, session } = await import("./client");
    localStorage.setItem("pi-controller.signed-in", "1");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json({ message: "expired" }, 401))
      .mockResolvedValueOnce(json(cookiePair("2")))
      .mockResolvedValueOnce(json({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(api.get("/nodes")).resolves.toEqual({ ok: true });
    const refresh = fetchMock.mock.calls[1];
    expect(refresh[0]).toContain("/auth/refresh");
    expect(refresh[1].body).toBeUndefined();
    expect(new Headers(refresh[1].headers).get("X-Client-Type")).toBe("web");
    expect(session.token).toBe("a-2");
  });

  it("moves an older saved token into the cookie and forgets the copy", async () => {
    const { refreshSession, session } = await import("./client");
    localStorage.setItem("pi-controller.refresh", "r-old");
    const fetchMock = vi.fn().mockResolvedValue(json(cookiePair("3")));
    vi.stubGlobal("fetch", fetchMock);
    await refreshSession();
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ refresh_token: "r-old" }); // sent once, to set the cookie
    expect(session.refreshToken).toBeNull();
    expect(session.signedIn).toBe(true);
  });

  it("signing out removes the marker", async () => {
    const { login, session } = await import("./client");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json(cookiePair("1"))));
    await login("admin", "pw");
    session.clear();
    expect(session.signedIn).toBe(false);
  });

  it("signs out everywhere only when the controller says it did", async () => {
    const { login, logoutEverywhere } = await import("./client");
    const fetchMock = vi.fn().mockResolvedValueOnce(json(cookiePair("1"))).mockResolvedValueOnce(json({ message: "nope" }, 500));
    vi.stubGlobal("fetch", fetchMock);
    await login("admin", "pw");
    await expect(logoutEverywhere()).rejects.toThrow("nope");
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(logoutEverywhere()).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[2][0]).toContain("/auth/logout-all");
  });

  it("signs out with the cookie alone when the access token has expired", async () => {
    const { logoutOnServer } = await import("./client");
    localStorage.setItem("pi-controller.signed-in", "1"); // a reload: no access token in memory, no token to read
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(logoutOnServer()).resolves.toBe(true);
    expect(fetchMock.mock.calls).toHaveLength(1);
    expect(fetchMock.mock.calls[0][0]).toContain("/auth/signout");
  });
});
