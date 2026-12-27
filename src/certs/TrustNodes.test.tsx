import { describe, expect, it } from "vitest";
import { askableNodes, rowFromPlan, rowFromResult, tally, trustRequest } from "./TrustNodes";
import type { PiNode } from "@/api/types";

const node = (id: number, status: string) => ({ id, name: `n${id}`, status }) as unknown as PiNode;

describe("TrustNodes", () => {
  it("asks only ready nodes", () => {
    expect(askableNodes([node(1, "ready"), node(2, "failed"), node(3, "unknown")]).map((n) => n.id)).toEqual([1]);
  });

  it("builds the add request and only carries the tick when given", () => {
    expect(trustRequest("  PEM\n", false)).toEqual({ kind: "certificate", cert_action: "add", cert_pem: "PEM", ack_risk: undefined });
    expect(trustRequest("PEM", true).ack_risk).toBe(true);
  });

  it("shows a refusal as left alone, and counts rows", () => {
    const plan = { summary: "", before: "", after: "", steps: [], warnings: [] };
    const rows = [
      rowFromPlan(node(1, "ready"), plan),
      rowFromPlan(node(2, "ready"), { ...plan, refused: "this authority is already trusted by the node" }),
      rowFromResult(node(3, "ready"), { change_id: "c", kind: "certificate", summary: "", state: "confirmed" }),
      rowFromResult(node(4, "ready"), { change_id: "c", kind: "certificate", summary: "", state: "rolled_back", detail: "update failed" }),
    ];
    expect(rows[1].note).toContain("already trusted");
    expect(rows[3]).toMatchObject({ state: "failed", note: "update failed" });
    expect(tally(rows)).toEqual({ ready: 1, refused: 1, failed: 1, done: 1 });
  });
});
