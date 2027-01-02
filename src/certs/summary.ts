import type { CertRequest } from "@/api/types";
import { expiryTone, type IssuedCert } from "./ServiceCerts";

const DAY_MS = 86_400_000;

export type Expiry = { state: "expired" | "soon" | "ok"; days: number } | { state: "unknown" };

/**
 * The one rule for how a certificate stands. The controller rounds days_left toward zero, so a certificate that ran out an hour
 * ago arrives as 0; when not_after can be read, that decides. Otherwise days_left below zero means expired, and anything else
 * is unknown rather than a guess. `days` is whole days left (0 means under a day) and is not set for unknown.
 */
export function expiryOf(c: Pick<IssuedCert, "not_after" | "days_left">, warnDays: number, now = Date.now()): Expiry {
  const at = c.not_after ? Date.parse(c.not_after) : NaN;
  if (Number.isFinite(at)) {
    const left = at - now;
    if (left <= 0) return { state: "expired", days: 0 };
    const days = Math.floor(left / DAY_MS);
    return { state: expiryTone(days, warnDays), days };
  }
  if (typeof c.days_left !== "number" || !Number.isFinite(c.days_left)) return { state: "unknown" };
  if (c.days_left < 0) return { state: "expired", days: 0 };
  return { state: expiryTone(c.days_left, warnDays), days: c.days_left };
}

export interface CertCounts { total: number; ok: number; soon: number; expired: number; unknown: number; nextDays?: number }

/** How many certificates are fine, inside the warning window, or expired, and the fewest days left on one that is still valid. */
export function certCounts(certs: IssuedCert[] | null | undefined, warnDays: number, now = Date.now()): CertCounts {
  const out: CertCounts = { total: 0, ok: 0, soon: 0, expired: 0, unknown: 0 };
  for (const c of certs ?? []) {
    out.total++;
    const e = expiryOf(c, warnDays, now);
    out[e.state]++;
    if ((e.state === "ok" || e.state === "soon") && (out.nextDays === undefined || e.days < out.nextDays)) out.nextDays = e.days;
  }
  return out;
}

export type RequestState = CertRequest["state"];
export const REQUEST_STATES: RequestState[] = ["pending", "approved", "denied"];

/** Requests per state. */
export function requestCounts(rows: CertRequest[]): Record<RequestState, number> {
  const out: Record<RequestState, number> = { pending: 0, approved: 0, denied: 0 };
  for (const r of rows) if (r.state in out) out[r.state]++;
  return out;
}

/**
 * Waiting requests first, oldest first, so a new request joins below the ones already there and the rows do not move under
 * someone about to press Approve. The decided ones follow, newest first.
 */
export function byAttention(rows: CertRequest[]): CertRequest[] {
  const waiting = (r: CertRequest) => r.state === "pending";
  return [...rows].sort((a, b) => Number(waiting(b)) - Number(waiting(a)) || (waiting(a) ? a.created_at.localeCompare(b.created_at) : b.created_at.localeCompare(a.created_at)));
}

/** What the badge says. */
export function expiryWords(e: Expiry): string {
  if (e.state === "unknown") return "can't tell";
  if (e.state === "expired") return "expired";
  return e.days < 1 ? "less than a day left" : `${e.days} day${e.days === 1 ? "" : "s"} left`;
}
