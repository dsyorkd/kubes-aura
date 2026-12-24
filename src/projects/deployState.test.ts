import { describe, expect, it } from "vitest";
import { deployView } from "./deployState";

describe("deployView", () => {
  it("does not offer the build form while the workloads are loading", () => {
    expect(deployView({ isPending: true, isError: false })).toBe("loading");
    expect(deployView({ isPending: false, isError: false, data: undefined })).toBe("loading");
  });
  it("does not offer it when the workloads could not be read", () => {
    expect(deployView({ isPending: false, isError: true })).toBe("error");
    expect(deployView({ isPending: false, isError: true, data: [] })).toBe("error");
  });
  it("offers it only once the cluster has answered that nothing is deployed", () => {
    expect(deployView({ isPending: false, isError: false, data: [] })).toBe("form");
  });
  it("shows the running project when there are workloads", () => {
    expect(deployView({ isPending: false, isError: false, data: [{}] })).toBe("deployed");
  });
});

import { watchState } from "./deployState";
describe("watchState", () => {
  it("tells a node that has not answered from one that cannot be reached", () => {
    const w = watchState([
      { name: "a", asked: [{ isPending: false, isError: false }] },
      { name: "b", asked: [{ isPending: true, isError: false }] },
      { name: "c", asked: [{ isPending: false, isError: true, error: new Error("timed out") }, { isPending: true, isError: false }] },
    ]);
    expect(w.loading).toEqual(["b"]);
    expect(w.unreachable).toEqual([{ name: "c", message: "timed out" }]);
  });
});
