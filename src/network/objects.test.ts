import { describe, expect, it } from "vitest";
import type { NetObject } from "@/api/types";
import { fieldsFor, hitGroup, proposedCount, summary } from "./objects";

const obj = (o: Partial<NetObject>): NetObject => ({ id: 1, kind: "vlan", name: "x", x: 0, y: 0, w: 100, h: 100, links: [], config: {}, proposed: false, ...o });

describe("hitGroup", () => {
  const big = obj({ id: 1, kind: "subnet", w: 500, h: 400 });
  const small = obj({ id: 2, kind: "vlan", x: 50, y: 50, w: 100, h: 100 });
  const chip = obj({ id: 3, kind: "lb", x: 60, y: 60, w: 50, h: 20 });

  it("picks the smallest group under the point", () => {
    expect(hitGroup([big, small, chip], 70, 70)?.id).toBe(2);
    expect(hitGroup([big, small, chip], 300, 300)?.id).toBe(1);
  });
  it("ignores non-groups, misses and the excluded object", () => {
    expect(hitGroup([chip], 70, 70)).toBeUndefined();
    expect(hitGroup([big], 900, 900)).toBeUndefined();
    expect(hitGroup([big, small], 70, 70, 2)?.id).toBe(1);
  });
});

describe("helpers", () => {
  it("counts proposals", () => expect(proposedCount([obj({ proposed: true }), obj({}), obj({ proposed: true })])).toBe(2));
  it("describes objects briefly", () => {
    expect(summary(obj({ config: { vlan_id: 20, cidr: "10.20.0.0/24" } }))).toBe("VLAN 20 · 10.20.0.0/24");
    expect(summary(obj({ kind: "lb", config: { type: "metallb-l2", pool_start: "10.0.0.200", pool_end: "10.0.0.220" } }))).toBe("metallb-l2 · 10.0.0.200–220");
    expect(summary(obj({ kind: "firewall" }))).toBe("");
  });
  it("describes an object whose config came back null", () => {
    expect(summary({ ...obj({ kind: "vlan" }), config: null } as unknown as NetObject)).toBe("");
  });
  it("has fields for the kinds with settings", () => {
    expect(fieldsFor("vlan").map((f) => f.key)).toEqual(["vlan_id", "cidr", "gateway"]);
    expect(fieldsFor("firewall")).toEqual([]);
  });
});
