import { describe, expect, it } from "vitest";
import type { CertRequest } from "@/api/types";
import { byAttention, certCounts, expiryOf, expiryWords, requestCounts } from "./summary";

const NOW = Date.parse("2027-01-02T12:00:00Z");
const DAY = 86_400_000;
// not_after follows days_left the way the controller computes it, except that days_left rounds toward zero.
const cert = (days_left: number) => ({ id: String(days_left), label: "x", serial: "1", not_after: new Date(NOW + days_left * DAY + (days_left >= 0 ? 3_600_000 : -3_600_000)).toISOString(), days_left });
const req = (id: string, state: CertRequest["state"], created_at: string): CertRequest => ({ id, label: id, names: null, ips: null, usage: "", state, created_at });

describe("certCounts", () => {
  it("splits by the warning window and finds the next expiry among valid ones", () => {
    expect(certCounts([cert(200), cert(20), cert(-2), cert(30)], 30, NOW)).toEqual({ total: 4, ok: 1, soon: 2, expired: 1, unknown: 0, nextDays: 20 });
    expect(certCounts(null, 30)).toEqual({ total: 0, ok: 0, soon: 0, expired: 0, unknown: 0 });
    expect(certCounts([cert(-1)], 30, NOW).nextDays).toBeUndefined();
  });
});

describe("expiryOf", () => {
  it("reads a certificate that expired an hour ago as expired, although days_left arrives as 0", () => {
    const c = { not_after: new Date(NOW - 3_600_000).toISOString(), days_left: 0 };
    expect(expiryOf(c, 30, NOW)).toEqual({ state: "expired", days: 0 });
    expect(certCounts([{ id: "a", label: "x", serial: "1", ...c }], 30, NOW)).toMatchObject({ expired: 1, soon: 0, ok: 0 });
    expect(expiryWords(expiryOf(c, 30, NOW))).toBe("expired");
  });

  it("says less than a day left for one that runs out within the day", () => {
    const e = expiryOf({ not_after: new Date(NOW + 3_600_000).toISOString(), days_left: 0 }, 30, NOW);
    expect(e).toEqual({ state: "soon", days: 0 });
    expect(expiryWords(e)).toBe("less than a day left");
  });

  it("falls back to days_left below zero when not_after cannot be read", () => {
    expect(expiryOf({ not_after: "", days_left: -1 }, 30, NOW)).toEqual({ state: "expired", days: 0 });
    expect(expiryOf({ not_after: "soon", days_left: 100 }, 30, NOW)).toEqual({ state: "ok", days: 100 });
  });

  it("says it can't tell when there is nothing to go on, and counts it apart", () => {
    const none = { not_after: "", days_left: undefined as unknown as number };
    expect(expiryOf(none, 30, NOW)).toEqual({ state: "unknown" });
    expect(expiryWords({ state: "unknown" })).toBe("can't tell");
    expect(certCounts([{ id: "a", label: "x", serial: "1", ...none }], 30, NOW)).toMatchObject({ total: 1, unknown: 1, expired: 0, soon: 0, ok: 0 });
  });
});

describe("requests", () => {
  const rows = [req("a", "approved", "2027-01-02"), req("b", "pending", "2027-01-01"), req("c", "pending", "2027-01-03"), req("d", "denied", "2027-01-04")];
  it("counts per state", () => expect(requestCounts(rows)).toEqual({ pending: 2, approved: 1, denied: 1 }));
  it("puts waiting ones first and oldest first, so a new one joins below; decided ones follow, newest first", () => expect(byAttention(rows).map((r) => r.id)).toEqual(["b", "c", "d", "a"]));
});
