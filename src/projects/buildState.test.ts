import { describe, expect, it } from "vitest";
import { clearGeneratedSecrets } from "@/lib/sessionSecrets";
import { buildOf } from "./buildState";

describe("build state", () => {
  it("is kept per project, so another project never sees or continues this one", () => {
    buildOf("web-db-lb").shownPassword = "db-secret";
    expect(buildOf("monitoring").shownPassword).toBeNull();
    expect(buildOf("monitoring").pending).toBeNull();
    expect(buildOf("web-db-lb").shownPassword).toBe("db-secret");
  });

  it("is forgotten at sign-out", () => {
    buildOf("web-db-lb").shownPassword = "db-secret";
    clearGeneratedSecrets();
    expect(buildOf("web-db-lb").shownPassword).toBeNull();
  });
});
