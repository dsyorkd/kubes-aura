// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PiNode } from "@/api/types";
import { GB } from "./format";
import { MAX_PER_ROLE, PROJECTS, canCustomize, customLayout, customRoles, layoutComponents, layoutSize, withCount } from "./catalog";
import PlacementPicker from "./PlacementPicker";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const project = (id: string) => PROJECTS.find((p) => p.id === id)!;
// Too small for any part, so the page only ever shows the fit checks and never a build (which needs a signed-in user).
const one = { id: 1, name: "alpha", memory: Math.round(0.4 * GB), status: "ready" } as PiNode;

describe("rearranging a project's layout (helpers)", () => {
  it("allows only projects built from parts that can be added one at a time", () => {
    expect(canCustomize(project("web-db"))).toBe(true);
    expect(canCustomize(project("web-db-lb"))).toBe(true);
    expect(canCustomize(project("monitoring"))).toBe(false); // its two parts are alternatives to one combined part
    expect(canCustomize(project("pihole"))).toBe(false); // has its own guided build
    expect(canCustomize(project("kubernetes"))).toBe(false);
  });

  it("offers the parts the project's own layouts use, front to back", () => {
    expect(customRoles(project("web-db-lb"))).toEqual(["load balancer", "web server", "database"]);
  });

  it("sets one part's count, keeps the others in order, and drops parts set to zero", () => {
    const p = project("web-db-lb");
    const start = p.layouts![0].tiers; // 1 lb, 2 web, 1 db
    expect(withCount(p, start, "web server", 3).map((t) => `${t.role}:${t.count}`)).toEqual(["load balancer:1", "web server:3", "database:1"]);
    expect(withCount(p, start, "load balancer", 0).map((t) => t.role)).toEqual(["web server", "database"]);
    expect(withCount(p, start, "web server", 99).find((t) => t.role === "web server")?.count).toBe(MAX_PER_ROLE);
    expect(withCount(p, start, "web server", -5).find((t) => t.role === "web server")).toBeUndefined();
  });

  it("makes an ordinary layout whose parts carry the project's memory needs", () => {
    const p = project("web-db");
    const mine = customLayout(p.layouts![0], withCount(p, p.layouts![0].tiers, "web server", 3));
    expect(layoutSize(mine)).toBe(4);
    const comps = layoutComponents(p, mine);
    expect(comps.filter((c) => c.role === "web server")).toHaveLength(3);
    expect(comps.find((c) => c.role === "database")?.minMemoryGB).toBe(2);
  });
});

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(<PlacementPicker project={project("web-db")} nodes={[one]} clusters={[]} />));
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

const click = (el: Element | null) => {
  if (!el) throw new Error("nothing to click");
  act(() => { el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 })); });
};
const text = (label: string) => host.querySelector(`[aria-label="${label}"]`)?.textContent;
const button = (name: string) => [...host.querySelectorAll("button")].find((b) => b.textContent === name) ?? null;

describe("making your own layout on the project page", () => {
  it("starts from the chosen layout, and changing a count redraws the diagram and the fit check", () => {
    expect(host.querySelector('[aria-label="Your own layout"]')).toBeNull();
    click(button("Two nodes"));
    click(button("Make your own"));
    expect(host.querySelector('[aria-label="Your own layout"]')).not.toBeNull();
    expect(text("web server count")).toBe("1");
    expect(host.querySelector('svg[aria-label^="2 nodes"]')).not.toBeNull();

    click(host.querySelector('[aria-label="More web server"]'));
    expect(text("web server count")).toBe("2");
    expect(host.querySelector('svg[aria-label^="3 nodes"]')).not.toBeNull();
    expect(host.textContent).not.toContain("Everything fits"); // the node cannot host them, and the page says so instead of offering a build
  });

  it("goes back to the starting layout, and leaves the custom one when a ready-made one is chosen", () => {
    click(button("Make your own"));
    click(host.querySelector('[aria-label="More database"]'));
    expect(text("database count")).toBe("2");
    click(host.querySelector("button.underline")); // "Back to ..."
    expect(text("database count")).toBe("1");
    click(button("Two web servers"));
    expect(host.querySelector('[aria-label="Your own layout"]')).toBeNull();
  });

  it("says so when every part is removed, and never offers a build for nothing", () => {
    click(button("Make your own"));
    click(host.querySelector('[aria-label="Fewer web server"]'));
    click(host.querySelector('[aria-label="Fewer database"]'));
    expect(host.textContent).toContain("Add at least one part.");
    expect(host.textContent).not.toContain("Everything fits");
  });
});
