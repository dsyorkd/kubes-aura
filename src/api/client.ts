import type { ApiErrorBody, TokenPair, User } from "./types";

const BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "/api/v1";
const REFRESH_KEY = "pi-controller.refresh";
// Sessions saved under the old product name stay signed in.
const LEGACY_REFRESH_KEY = "kubes-aura.refresh";

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
    this.name = "ApiError";
  }
}

// The access token lives in memory only (15 min TTL). The refresh token is kept
// in localStorage so a reload doesn't force a re-login.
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
  set(pair: TokenPair) {
    signOutNotice.set(false); // a new sign-in; the old warning no longer applies
    accessToken = pair.access_token;
    localStorage.setItem(REFRESH_KEY, pair.refresh_token);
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
  },
  onLost(fn: () => void) { onSessionLost = fn; },
};

async function fail(res: Response): Promise<never> {
  let body: ApiErrorBody = {};
  try { body = await res.json(); } catch { /* non-JSON error body */ }
  throw new ApiError(res.status, body.message ?? body.error ?? res.statusText, body.code);
}

async function parse<T>(res: Response): Promise<T> {
  if (res.ok) return (res.status === 204 ? undefined : await res.json()) as T;
  return fail(res);
}

function send(path: string, init: RequestInit, withAuth: boolean) {
  const headers = new Headers(init.headers);
  if (init.body) headers.set("Content-Type", "application/json");
  if (withAuth && accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
  return fetch(`${BASE}${path}`, { ...init, headers });
}

export async function refreshSession(): Promise<TokenPair | null> {
  const rt = session.refreshToken;
  if (!rt) { retrying = false; return null; } // nothing to retry: it was removed (signed out in another tab)
  const gen = generation;
  refreshing ??= (async () => {
    try {
      const res = await send("/auth/refresh", {
        method: "POST", body: JSON.stringify({ refresh_token: rt }),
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
  if (res.status === 401 && session.refreshToken) {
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

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) }),
  put: <T>(path: string, body: unknown) =>
    request<T>(path, { method: "PUT", body: JSON.stringify(body) }),
  del: <T>(path: string) => request<T>(path, { method: "DELETE" }),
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
    const ours = e.key === REFRESH_KEY || e.key === LEGACY_REFRESH_KEY;
    if ((e.key === null || ours) && e.newValue === null && !session.refreshToken) fn();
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

/** The whole logout, refresh included, gives up after this, so a sign-in waiting on it is never held up for long. */
export const LOGOUT_TIMEOUT_MS = 8000;

async function endSessionOnServer(): Promise<boolean> {
  const access = accessToken;
  const refresh = session.refreshToken;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), LOGOUT_TIMEOUT_MS);
  const post = (path: string, token: string | null, body?: unknown) =>
    fetch(`${BASE}${path}`, {
      signal: abort.signal,
      method: "POST",
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  try {
    let res = access ? await post("/auth/logout", access) : null;
    if ((!res || res.status === 401) && refresh) {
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
