import type { ApiErrorBody, TokenPair, User } from "./types";
import { takeEvents } from "./sse";
import { noteSaved } from "@/guard/saved";

const BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "/api/v1";
const REFRESH_KEY = "pi-controller.refresh";
// Sessions saved under the old product name stay signed in.
const LEGACY_REFRESH_KEY = "kubes-aura.refresh";
// A controller that sends the refresh token only as an HttpOnly cookie leaves nothing here to read. This marker says
// this browser is signed in, so a reload knows to ask for a new access token. It is not a secret.
const SIGNED_IN_KEY = "pi-controller.signed-in";

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string, public needsConfirm?: boolean, public namespaces?: string[]) {
    super(message);
    this.name = "ApiError";
  }
}

// The access token lives in memory only (15 min TTL). The refresh token is an HttpOnly cookie the page cannot read.
// Only a controller that still sends it in the body (an older one, or plain http to another address) leaves a copy in
// localStorage, and that copy is removed as soon as a controller moves it into the cookie.
let accessToken: string | null = null;
let onSessionLost: () => void = () => {};
let refreshing: Promise<TokenPair | null> | null = null;
// Bumped on every clear() so a refresh that finishes after logout can't revive the session.
let generation = 0;
// True while the last refresh failed only because the controller could not be
// reached (offline, restarting, rate limited, a 5xx). The refresh token is kept
// then; only the server saying the token is not valid ends the session.
let retrying = false;

export const session = {
  get token() { return accessToken; },
  get refreshToken() { return localStorage.getItem(REFRESH_KEY) ?? localStorage.getItem(LEGACY_REFRESH_KEY); },
  /** This browser has a session to refresh: a saved token, or the marker left when the cookie holds it. */
  get signedIn() { return !!this.refreshToken || localStorage.getItem(SIGNED_IN_KEY) === "1"; },
  set(pair: TokenPair) {
    signOutNotice.set(false); // a new sign-in; the old warning no longer applies
    accessToken = pair.access_token;
    localStorage.setItem(SIGNED_IN_KEY, "1");
    if (pair.refresh_token) localStorage.setItem(REFRESH_KEY, pair.refresh_token);
    else localStorage.removeItem(REFRESH_KEY); // the cookie holds it now; a copy a script could read must not stay
    localStorage.removeItem(LEGACY_REFRESH_KEY); // an old token must not linger once the new one is saved
  },
  /** The controller could not be reached to refresh; the session is kept and the caller should try again. */
  get retrying() { return retrying; },
  clear() {
    generation++;
    retrying = false;
    accessToken = null;
    localStorage.removeItem(REFRESH_KEY);
    localStorage.removeItem(LEGACY_REFRESH_KEY);
    localStorage.removeItem(SIGNED_IN_KEY);
  },
  onLost(fn: () => void) { onSessionLost = fn; },
};

async function fail(res: Response): Promise<never> {
  let body: ApiErrorBody = {};
  try { body = await res.json(); } catch { /* non-JSON error body */ }
  throw new ApiError(res.status, body.message ?? body.error ?? res.statusText, body.code, body.needs_confirm || undefined, body.namespaces);
}

async function parse<T>(res: Response): Promise<T> {
  if (res.ok) return (res.status === 204 ? undefined : await res.json()) as T;
  return fail(res);
}

function send(path: string, init: RequestInit, withAuth: boolean) {
  const headers = new Headers(init.headers);
  headers.set("X-Client-Type", "web"); // this page: the controller keeps its refresh token in a cookie
  if (init.body) headers.set("Content-Type", "application/json");
  if (withAuth && accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
  return fetch(`${BASE}${path}`, { ...init, headers });
}

export async function refreshSession(): Promise<TokenPair | null> {
  const rt = session.refreshToken; // only an older controller leaves one to send; otherwise the cookie goes along by itself
  if (!session.signedIn) { retrying = false; return null; } // nothing to retry: it was removed (signed out in another tab)
  const gen = generation;
  refreshing ??= (async () => {
    try {
      const res = await send("/auth/refresh", {
        method: "POST", body: rt ? JSON.stringify({ refresh_token: rt }) : undefined,
      }, false);
      const pair = await parse<TokenPair>(res);
      if (gen !== generation) return null; // logged out while refreshing
      retrying = false;
      session.set(pair);
      return pair;
    } catch (e) {
      if (gen !== generation) return null;
      // Only a refusal of the token itself (401, or 400 for one that is malformed)
      // ends the session. A restart, a Wi-Fi blip, a 429 or a 5xx must not.
      if (e instanceof ApiError && (e.status === 401 || e.status === 400)) {
        session.clear();
        onSessionLost(); // the same sign-out as any other lost session, so everything held for the user is dropped
      } else retrying = true;
      return null;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

async function authed(path: string, init: RequestInit): Promise<Response> {
  let res = await send(path, init, true);
  if (res.status === 401 && session.signedIn) {
    if (await refreshSession()) res = await send(path, init, true);
    else if (session.retrying) throw new ApiError(503, "The controller can't be reached right now. Trying again shortly.");
  }
  if (res.status === 401) onSessionLost();
  return res;
}

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  return parse<T>(await authed(path, init));
}

/** For endpoints that answer with a file or plain text (kubeconfig, pod logs) instead of JSON. */
export async function requestText(path: string): Promise<string> {
  const res = await authed(path, {});
  return res.ok ? res.text() : fail(res);
}

/**
 * Follows a server-sent-events endpoint with the session's token (the browser's EventSource cannot send one).
 * Calls onData for each data event and resolves with why it ended: the server's own reason, or "dropped"
 * when the connection closed without one. An abort resolves with "stopped".
 */
export async function streamEvents(path: string, onData: (data: string) => void, signal: AbortSignal): Promise<string> {
  const res = await authed(path, { signal });
  if (!res.ok || !res.body) return fail(res);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return "dropped";
      const { events, rest } = takeEvents(pending + decoder.decode(value, { stream: true }));
      pending = rest;
      for (const e of events) {
        if (e.event === "end") return e.data || "closed";
        onData(e.data);
      }
    }
  } catch (e) {
    if (signal.aborted) return "stopped";
    throw e;
  } finally {
    reader.cancel().catch(() => undefined);
  }
}

// A write the controller accepted: tells the unsaved-edit guard that what was typed has been sent.
const saved = <T>(p: Promise<T>) => p.then((v) => { noteSaved(); return v; });

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown, headers?: HeadersInit) =>
    saved(request<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body), headers })),
  put: <T>(path: string, body: unknown) =>
    saved(request<T>(path, { method: "PUT", body: JSON.stringify(body) })),
  del: <T>(path: string, headers?: HeadersInit) => saved(request<T>(path, { method: "DELETE", headers })),
  text: requestText,
};

export async function login(username: string, password: string): Promise<User> {
  // The controller's logout ends every session of the user. A logout still in flight when the user signs in
  // again must finish first, or it could land after the new session exists and end that one too. It has a hard
  // timeout (below), so this cannot hang the login.
  if (pendingLogout) await pendingLogout;
  const res = await send("/auth/login", {
    method: "POST", body: JSON.stringify({ username, password }),
  }, false);
  const pair = await parse<TokenPair>(res);
  session.set(pair);
  return pair.user;
}

/**
 * Calls fn when another tab signs out, which shows as the saved refresh token
 * being removed. Only removal counts: another tab refreshing replaces the token
 * and must not sign this one out. Returns a function that stops listening.
 */
export function onSignedOutElsewhere(fn: () => void): () => void {
  const listener = (e: StorageEvent) => {
    const ours = e.key === REFRESH_KEY || e.key === LEGACY_REFRESH_KEY || e.key === SIGNED_IN_KEY;
    if ((e.key === null || ours) && e.newValue === null && !session.signedIn) fn();
  };
  window.addEventListener("storage", listener);
  return () => window.removeEventListener("storage", listener);
}

/**
 * Ends the session on the controller, which invalidates every token of this user
 * (POST /auth/logout), not just this tab's copy. It reads the tokens it needs
 * before its first await, so the caller can clear the local session right after
 * calling it. Best effort: if the controller cannot be reached the local session
 * is still cleared, and this resolves to false.
 */
export function logoutOnServer(): Promise<boolean> {
  const run = endSessionOnServer();
  const settled = run.finally(() => { if (pendingLogout === settled) pendingLogout = null; });
  pendingLogout = settled;
  return settled;
}

let pendingLogout: Promise<boolean> | null = null;

/** Ends every session of this user on every device (POST /auth/logout-all). Throws if the controller did not do it. */
export async function logoutEverywhere(): Promise<void> {
  await api.post<void>("/auth/logout-all");
}

/** The whole logout, refresh included, gives up after this, so a sign-in waiting on it is never held up for long. */
export const LOGOUT_TIMEOUT_MS = 8000;

async function endSessionOnServer(): Promise<boolean> {
  const access = accessToken;
  const refresh = session.refreshToken;
  const signedIn = session.signedIn;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), LOGOUT_TIMEOUT_MS);
  const post = (path: string, token: string | null, body?: unknown) =>
    fetch(`${BASE}${path}`, {
      signal: abort.signal,
      method: "POST",
      headers: { "X-Client-Type": "web", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  try {
    let res = access ? await post("/auth/logout", access) : null;
    if ((!res || res.status === 401) && signedIn) {
      if (!refresh) {
        // The refresh token is an HttpOnly cookie: the controller ends the session it belongs to, with no access token.
        const r = await post("/auth/signout", null);
        return r.ok || r.status === 401 || r.status === 404; // 404: an older controller, which has no cookie to clear
      }
      // The access token had expired: get a fresh one with the saved refresh token, then log out with it.
      const r = await post("/auth/refresh", null, { refresh_token: refresh });
      if (r.status === 401 || r.status === 400) return true; // already invalid on the controller
      if (!r.ok) return false;
      const pair = (await r.json()) as TokenPair;
      res = await post("/auth/logout", pair.access_token);
    }
    return !res || res.ok || res.status === 401;
  } catch {
    return false; // unreachable, or the timeout aborted it
  } finally {
    clearTimeout(timer);
  }
}

// Set when sign-out could not reach the controller: the user is signed out here,
// but their session on the controller may still be valid until it expires.
let signOutWarning = false;
const warningListeners = new Set<() => void>();
export const signOutNotice = {
  get shown() { return signOutWarning; },
  set(v: boolean) {
    if (signOutWarning === v) return;
    signOutWarning = v;
    warningListeners.forEach((fn) => fn());
  },
  subscribe(fn: () => void) { warningListeners.add(fn); return () => void warningListeners.delete(fn); },
};
