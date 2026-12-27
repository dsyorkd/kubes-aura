import { describe, expect, it } from "vitest";
import { clusterQuery } from "./hooks";

describe("clusterQuery", () => {
  it("runs for a real cluster id", () => {
    expect(clusterQuery(3).enabled).toBe(true);
  });

  it("stops when the page has just deleted the cluster, so it does not ask for one that is gone", () => {
    expect(clusterQuery(3, false).enabled).toBe(false);
  });

  it("never runs for an invalid id", () => {
    expect(clusterQuery(NaN).enabled).toBe(false);
  });
});
