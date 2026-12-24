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
