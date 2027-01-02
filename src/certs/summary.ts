import type { CertRequest } from "@/api/types";
import { expiryTone, type IssuedCert } from "./ServiceCerts";

export interface CertCounts { total: number; ok: number; soon: number; expired: number; nextDays?: number }

/** How many certificates are fine, inside the warning window, or expired, and the fewest days left on one that is still valid. */
export function certCounts(certs: IssuedCert[] | null | undefined, warnDays: number): CertCounts {
  const out: CertCounts = { total: 0, ok: 0, soon: 0, expired: 0 };
  for (const c of certs ?? []) {
    out.total++;
    const t = expiryTone(c.days_left, warnDays);
    out[t]++;
    if (t !== "expired" && (out.nextDays === undefined || c.days_left < out.nextDays)) out.nextDays = c.days_left;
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

/** Waiting requests first, then the rest newest first, so what needs a decision is at the top. */
export function byAttention(rows: CertRequest[]): CertRequest[] {
  return [...rows].sort((a, b) => Number(b.state === "pending") - Number(a.state === "pending") || b.created_at.localeCompare(a.created_at));
}
