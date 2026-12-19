import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

class FakeSocket {
  static last: FakeSocket;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public url: string, public protocols: string[]) { FakeSocket.last = this; }
  send(d: string) { this.sent.push(d); }
  close() { this.onclose?.(); }
}

describe("live updates", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal("WebSocket", FakeSocket);
    vi.stubGlobal("window", { location: { href: "https://ui.example/nodes" } });
    const store = new Map<string, string>([["pi-controller.refresh", "r"]]);
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("maps topics to query keys", async () => {
    const { keysForTopic } = await import("./live");
    expect(keysForTopic("nodes")).toEqual([["nodes"], ["clusters"]]);
    expect(keysForTopic("clusters")).toEqual([["clusters"]]);
    expect(keysForTopic("gpio")).toEqual([["nodes"]]);
    expect(keysForTopic("bogus")).toEqual([]);
  });

  it("connects with the token as a subprotocol, subscribes, and invalidates on events", async () => {
    const { session } = await import("./client");
    const { startLiveUpdates, live, pollInterval } = await import("./live");
    session.set({ access_token: "tok", refresh_token: "r", token_type: "Bearer", expires_in: 900,
      user: { id: 1, username: "a", role: "admin", disabled: false } });
    const qc = new QueryClient();
    const invalidate = vi.spyOn(qc, "invalidateQueries");

    const stop = startLiveUpdates(qc);
    await vi.waitFor(() => expect(FakeSocket.last).toBeDefined());
    const ws = FakeSocket.last;
    expect(ws.url).toBe("wss://ui.example/api/v1/ws");
    expect(ws.url).not.toContain("tok"); // never in the URL
    expect(ws.protocols).toEqual(["bearer", "tok"]);

    ws.onopen?.();
    expect(JSON.parse(ws.sent[0])).toMatchObject({ type: "subscribe", payload: { topics: ["nodes", "clusters", "gpio"] } });
    expect(pollInterval()).toBe(10_000); // polling until the subscription is confirmed

    ws.onmessage?.({ data: JSON.stringify({ type: "subscribed" }) });
    expect(live.connected).toBe(true);
    expect(pollInterval()).toBe(60_000);

    invalidate.mockClear();
    ws.onmessage?.({ data: JSON.stringify({ type: "event", topic: "clusters", event: "cluster.updated" }) });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["clusters"] });

    stop();
    expect(live.connected).toBe(false);
  });
});
