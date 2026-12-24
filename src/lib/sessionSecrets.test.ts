import { describe, expect, it } from "vitest";
import { clearGeneratedSecrets, clearOnSignOut } from "./sessionSecrets";

describe("generated secrets", () => {
  it("are forgotten for every page that registered, when the user signs out", () => {
    let a: string | null = "db-password";
    let b: string | null = "pihole-password";
    clearOnSignOut(() => { a = null; });
    clearOnSignOut(() => { b = null; });
    clearGeneratedSecrets();
    expect(a).toBeNull();
    expect(b).toBeNull();
  });
});
