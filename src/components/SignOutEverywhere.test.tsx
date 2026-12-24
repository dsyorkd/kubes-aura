import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import SignOutEverywhere from "./SignOutEverywhere";

vi.mock("@/auth/AuthContext", () => ({ useAuth: () => ({ logoutAll: vi.fn() }) }));

describe("SignOutEverywhere", () => {
  it("offers the button first, and asks before ending anything", () => {
    const html = renderToString(<SignOutEverywhere />);
    expect(html).toContain("Sign out everywhere");
    expect(html).not.toContain("Yes, sign out everywhere");
  });
});
