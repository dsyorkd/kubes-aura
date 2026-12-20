import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import ErrorBoundary from "./ErrorBoundary";

describe("ErrorBoundary", () => {
  it("renders children when nothing is wrong", () => {
    expect(renderToString(<ErrorBoundary><p>fine</p></ErrorBoundary>)).toContain("fine");
  });

  it("turns a render error into a message with a retry", () => {
    const state = ErrorBoundary.getDerivedStateFromError(new Error("boom"));
    const b = new ErrorBoundary({ children: <p>never</p> });
    b.state = { error: null, ...state };
    const html = renderToString(<>{b.render()}</>);
    expect(html).toContain("This page hit a problem");
    expect(html).toContain("boom");
    expect(html).toContain("Try again");
    expect(html).not.toContain("never");
  });

  it("clears the error when the route changes", () => {
    const next = ErrorBoundary.getDerivedStateFromProps({ children: null, resetKey: "/nodes" }, { error: new Error("x"), key: "/network" });
    expect(next).toEqual({ error: null, key: "/nodes" });
    expect(ErrorBoundary.getDerivedStateFromProps({ children: null, resetKey: "/a" }, { error: new Error("x"), key: "/a" })).toBeNull();
    vi.restoreAllMocks();
  });
});
