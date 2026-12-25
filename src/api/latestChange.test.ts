import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const reply = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("the newest change on a node", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("is the change itself when the node has one", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply(200, { change_id: "1-a", state: "confirmed" })));
    const { fetchLatestSystemChange } = await import("./hooks");
    await expect(fetchLatestSystemChange(1)).resolves.toMatchObject({ state: "confirmed" });
  });

  it("is null when the controller answers 204 because nothing has been changed yet", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply(204)));
    const { fetchLatestSystemChange } = await import("./hooks");
    await expect(fetchLatestSystemChange(1)).resolves.toBeNull();
  });

  it("is null for a controller that still answers 404", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply(404, { message: "no change" })));
    const { fetchLatestSystemChange } = await import("./hooks");
    await expect(fetchLatestSystemChange(1)).resolves.toBeNull();
  });
});
