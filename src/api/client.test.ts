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
