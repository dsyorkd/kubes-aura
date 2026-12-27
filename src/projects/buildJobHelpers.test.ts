import { describe, expect, it } from "vitest";
import { buildProblems, defaultGitUrl, guardHint, lacksRunnerBuild } from "./buildJobHelpers";

const good = { nodeId: 2, gitUrl: "http://192.168.1.5:3030", token: "tok-1234567890", name: "" };

describe("buildProblems", () => {
  it("accepts a good form, with or without a name", () => {
    expect(buildProblems(good)).toEqual([]);
    expect(buildProblems({ ...good, name: "pi-ci.1" })).toEqual([]);
    expect(buildProblems({ ...good, gitUrl: "https://git.lan" })).toEqual([]);
  });
  it("refuses addresses with a path or an account, and a short or odd token", () => {
    expect(buildProblems({ ...good, gitUrl: "http://192.168.1.5:3030/x" })).toHaveLength(1);
    expect(buildProblems({ ...good, gitUrl: "http://me@192.168.1.5" })).toHaveLength(1);
    expect(buildProblems({ ...good, gitUrl: "ftp://192.168.1.5" })).toHaveLength(1);
    expect(buildProblems({ ...good, token: "abc" })).toHaveLength(1);
    expect(buildProblems({ ...good, token: "abcdefgh'ij" })).toHaveLength(1);
    expect(buildProblems({ ...good, name: "a b" })).toHaveLength(1);
    expect(buildProblems({ ...good, nodeId: 0 })).toHaveLength(1);
  });
});

describe("lacksRunnerBuild", () => {
  it("flags 32-bit nodes only", () => {
    for (const a of ["arm", "armv7l", "armv6l", "armhf", "i686"]) expect(lacksRunnerBuild(a)).toBe(true);
    for (const a of ["arm64", "aarch64", "amd64", "x86_64", "", undefined]) expect(lacksRunnerBuild(a)).toBe(false);
  });
});

describe("helpers", () => {
  it("takes the trailing slash off the web address", () => {
    expect(defaultGitUrl("http://10.0.0.1:3030/")).toBe("http://10.0.0.1:3030");
    expect(defaultGitUrl(undefined)).toBe("");
  });
  it("only has a hint when the check fails", () => {
    expect(guardHint({ enabled: true, running: false })).toBeUndefined();
    expect(guardHint({ enabled: true, running: false, guard_error: "the job network rules are missing" })).toContain("rules are missing");
  });
});
