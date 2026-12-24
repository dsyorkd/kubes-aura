import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import ErrorBoundary, { isLoadFailure } from "./ErrorBoundary";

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

  it("tells the person to reload, with no retry, when a page could not be fetched after an update", () => {
    for (const message of ["Failed to fetch dynamically imported module: /assets/Observability-abc.js", "error loading dynamically imported module", "Importing a module script failed."]) {
      const b = new ErrorBoundary({ children: <p>never</p> });
      b.state = { error: null, ...ErrorBoundary.getDerivedStateFromError(new Error(message)) };
      const html = renderToString(<>{b.render()}</>);
      expect(html).toContain("This page was updated");
      expect(html).toContain("Reload");
      expect(html).not.toContain("Try again");
    }
  });
  it("does not mistake an ordinary error for a failed load", () => {
    expect(isLoadFailure(new Error("Cannot read properties of undefined"))).toBe(false);
    expect(isLoadFailure(Object.assign(new Error("x"), { name: "ChunkLoadError" }))).toBe(true);
  });
});
