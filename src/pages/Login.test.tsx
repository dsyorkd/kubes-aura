import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { signOutNotice } from "@/api/client";
import { AuthProvider } from "@/auth/AuthContext";
import Login from "./Login";

function html() {
  return renderToString(
    <QueryClientProvider client={new QueryClient()}><MemoryRouter><AuthProvider><Login /></AuthProvider></MemoryRouter></QueryClientProvider>,
  ).split("<!-- -->").join("");
}

describe("Login", () => {
  afterEach(() => signOutNotice.set(false));

  it("says the session on the controller may still be valid when sign-out could not reach it", () => {
    expect(html()).not.toContain("may still be valid");
    signOutNotice.set(true);
    expect(html()).toContain("may still be valid until it expires");
  });
});
