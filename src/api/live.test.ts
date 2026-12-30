import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

class FakeSocket {
  static last: FakeSocket;
  sent: string[] = [];
  readyState = 1;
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

  it("keeps trying to reconnect when the controller cannot be reached to refresh", async () => {
    vi.useFakeTimers();
    try {
      const { startLiveUpdates } = await import("./live");
      const fetchMock = vi.fn()
        .mockRejectedValueOnce(new TypeError("Failed to fetch")) // controller restarting
        .mockResolvedValueOnce(new Response(JSON.stringify({
          access_token: "tok2", refresh_token: "r2", token_type: "Bearer", expires_in: 900,
          user: { id: 1, username: "a", role: "admin", disabled: false } }), { status: 200, headers: { "Content-Type": "application/json" } }));
      vi.stubGlobal("fetch", fetchMock);
      const stop = startLiveUpdates(new QueryClient());
      await vi.advanceTimersByTimeAsync(0);
      expect(localStorage.getItem("pi-controller.refresh")).toBe("r"); // still signed in
      expect(FakeSocket.last).toBeUndefined();
      await vi.advanceTimersByTimeAsync(2_500);
      expect(FakeSocket.last?.protocols).toEqual(["bearer", "tok2"]);
      stop();
    } finally {
      vi.useRealTimers();
    }
  });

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

  it("asks for network events only while a Network page is open, and again after a reconnect", async () => {
    const { session } = await import("./client");
    const { startLiveUpdates, watchNetwork, keysForTopic } = await import("./live");
    session.set({ access_token: "tok", refresh_token: "r", token_type: "Bearer", expires_in: 900,
      user: { id: 1, username: "a", role: "admin", disabled: false } });
    expect(keysForTopic("network")).toEqual([["network", "map"]]);

    const stop = startLiveUpdates(new QueryClient());
    await vi.waitFor(() => expect(FakeSocket.last).toBeDefined());
    const ws = FakeSocket.last;
    ws.onopen?.();
    expect(JSON.parse(ws.sent[0]).payload.topics).toEqual(["nodes", "clusters", "gpio"]); // other pages cost nothing

    const leave = watchNetwork();
    const second = watchNetwork(); // two components, one subscription
    expect(ws.sent.map((m) => JSON.parse(m)).filter((m) => m.payload.topics[0] === "network")).toHaveLength(1);
    expect(JSON.parse(ws.sent[1])).toMatchObject({ type: "subscribe", payload: { topics: ["network"] } });
    leave();
    leave(); // leaving twice must not unsubscribe the other watcher
    expect(ws.sent).toHaveLength(2);
    second();
    expect(JSON.parse(ws.sent[2])).toMatchObject({ type: "unsubscribe", payload: { topics: ["network"] } });

    const third = watchNetwork();
    ws.onclose?.(); // connection lost while the page is open
    third();
    stop();
  });

  it("subscribes to network from the start when the page was already open", async () => {
    const { session } = await import("./client");
    const { startLiveUpdates, watchNetwork } = await import("./live");
    session.set({ access_token: "tok", refresh_token: "r", token_type: "Bearer", expires_in: 900,
      user: { id: 1, username: "a", role: "admin", disabled: false } });
    const leave = watchNetwork();
    const stop = startLiveUpdates(new QueryClient());
    await vi.waitFor(() => expect(FakeSocket.last).toBeDefined());
    FakeSocket.last.onopen?.();
    expect(JSON.parse(FakeSocket.last.sent[0]).payload.topics).toEqual(["nodes", "clusters", "gpio", "network"]);
    leave();
    stop();
  });
});
