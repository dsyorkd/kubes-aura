import type { QueryClient } from "@tanstack/react-query";
import { refreshSession, session } from "./client";

/**
 * Live updates over pi-controller's WebSocket (GET /api/v1/ws, protocol in the controller's docs/websocket.md).
 * Events only tell us *what* changed; we invalidate the matching queries and let React Query refetch,
 * which keeps the REST API the single source of truth.
 */

const POLL_FALLBACK = 10_000;
const POLL_WHEN_LIVE = 60_000;
const TOPICS = ["nodes", "clusters", "gpio"];

let connected = false;
let socket: WebSocket | null = null;
let networkWatchers = 0;
const listeners = new Set<() => void>();

export const live = {
  get connected() { return connected; },
  subscribe(fn: () => void) { listeners.add(fn); return () => void listeners.delete(fn); },
};

function setConnected(v: boolean) {
  if (connected === v) return;
  connected = v;
  listeners.forEach((fn) => fn());
}

/** Query refetch interval: slow while the socket is up, fast polling as the fallback. */
export const pollInterval = () => (connected ? POLL_WHEN_LIVE : POLL_FALLBACK);

function wsUrl() {
  const base = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "/api/v1";
  const u = new URL(`${base}/ws`, window.location.href);
  u.protocol = u.protocol === "https:" ? "wss:" : "ws:";
  return u.toString();
}

/** Maps a server event topic to the query keys that need a refetch. */
export function keysForTopic(topic: string): string[][] {
  switch (topic) {
    case "nodes": return [["nodes"], ["clusters"]]; // node.* changes cluster membership counts too
    case "clusters": return [["clusters"]];
    case "gpio": return [["nodes"]]; // GPIO lists are keyed under their node
    case "network": return [["network", "map"]];
    default: return [];
  }
}

/**
 * Asks the controller for network.changed events for as long as the caller is mounted. Only the
 * Network page needs them, and the controller only looks for changes while someone has asked, so
 * every other page costs the nodes nothing.
 */
export function watchNetwork(): () => void {
  networkWatchers++;
  if (networkWatchers === 1) sendTopics("subscribe");
  let done = false;
  return () => {
    if (done) return;
    done = true;
    networkWatchers--;
    if (networkWatchers === 0) sendTopics("unsubscribe");
  };
}

function sendTopics(type: "subscribe" | "unsubscribe") {
  if (socket && socket.readyState === 1) socket.send(JSON.stringify({ type, request_id: "net", payload: { topics: ["network"] } }));
}

/** Opens the socket and keeps it open (with backoff) until the returned stop() is called. */
export function startLiveUpdates(qc: QueryClient): () => void {
  let ws: WebSocket | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let attempt = 0;
  let stopped = false;

  const refetchAll = () => TOPICS.forEach((t) => keysForTopic(t).forEach((queryKey) => qc.invalidateQueries({ queryKey })));

  async function connect() {
    if (stopped) return;
    // Access tokens last ~15 min and the server doesn't close the socket on expiry, so refresh before each (re)connect.
    if (!session.token || attempt > 0) {
      if (!(await refreshSession())) {
        // Gone for good: the next API call signs the user out. Only unreachable:
        // keep trying, the controller may just be restarting.
        if (session.retrying && !stopped) {
          attempt++;
          timer = setTimeout(connect, Math.min(30_000, 1000 * 2 ** attempt));
        }
        return;
      }
    }
    if (stopped || !session.token) return;

    ws = new WebSocket(wsUrl(), ["bearer", session.token]);
    socket = ws;
    ws.onopen = () => {
      attempt = 0;
      ws?.send(JSON.stringify({ type: "subscribe", request_id: "1", payload: { topics: networkWatchers > 0 ? [...TOPICS, "network"] : TOPICS } }));
    };
    ws.onmessage = (e) => {
      let msg: { type?: string; topic?: string; request_id?: string };
      try { msg = JSON.parse(String(e.data)); } catch { return; }
      if (msg.type === "subscribed" && msg.request_id === "net") return;
      if (msg.type === "subscribed") {
        setConnected(true);
        refetchAll(); // events aren't replayed, so catch up on anything missed while disconnected
      } else if (msg.type === "event" && msg.topic) {
        keysForTopic(msg.topic).forEach((queryKey) => qc.invalidateQueries({ queryKey }));
      }
    };
    ws.onclose = () => {
      setConnected(false);
      ws = null;
      socket = null;
      if (stopped) return;
      attempt++;
      timer = setTimeout(connect, Math.min(30_000, 1000 * 2 ** attempt));
    };
    ws.onerror = () => ws?.close();
  }

  void connect();
  return () => {
    stopped = true;
    clearTimeout(timer);
    ws?.close();
    socket = null;
    setConnected(false);
  };
}
