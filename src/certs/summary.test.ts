import { describe, expect, it } from "vitest";
import type { CertRequest } from "@/api/types";
import { byAttention, certCounts, requestCounts } from "./summary";

const cert = (days_left: number) => ({ id: String(days_left), label: "x", serial: "1", not_after: "", days_left });
const req = (id: string, state: CertRequest["state"], created_at: string): CertRequest => ({ id, label: id, names: null, ips: null, usage: "", state, created_at });

describe("certCounts", () => {
  it("splits by the warning window and finds the next expiry among valid ones", () => {
    expect(certCounts([cert(200), cert(20), cert(-2), cert(30)], 30)).toEqual({ total: 4, ok: 1, soon: 2, expired: 1, nextDays: 20 });
    expect(certCounts(null, 30)).toEqual({ total: 0, ok: 0, soon: 0, expired: 0 });
    expect(certCounts([cert(-1)], 30).nextDays).toBeUndefined();
  });
});

describe("requests", () => {
  const rows = [req("a", "approved", "2027-01-02"), req("b", "pending", "2027-01-01"), req("c", "pending", "2027-01-03"), req("d", "denied", "2027-01-04")];
  it("counts per state", () => expect(requestCounts(rows)).toEqual({ pending: 2, approved: 1, denied: 1 }));
  it("puts waiting ones first, newest first within each group", () => expect(byAttention(rows).map((r) => r.id)).toEqual(["c", "b", "d", "a"]));
});
