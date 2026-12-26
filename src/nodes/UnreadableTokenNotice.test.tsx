import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import UnreadableTokenNotice from "./UnreadableTokenNotice";

const html = (secret_unreadable?: boolean) =>
  renderToString(<UnreadableTokenNotice node={{ secret_unreadable }} />).split("&#x27;").join("'");

describe("UnreadableTokenNotice", () => {
  it("says what happened and what to do when the token cannot be read", () => {
    const out = html(true);
    expect(out).toContain("stored agent token cannot be read");
    expect(out).toContain("choose Replace");
  });
  it("shows nothing for a node whose token reads fine", () => {
    expect(html(false)).toBe("");
    expect(html(undefined)).toBe("");
  });
});
