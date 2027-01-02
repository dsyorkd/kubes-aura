// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PiNode } from "@/api/types";
import { GB } from "./format";
import { PROJECTS } from "./catalog";
import PlacementPicker from "./PlacementPicker";
import { dropTarget } from "./PlacementBoard";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Small nodes, so no plan is ever complete and the page shows the fit checks and never a build (which needs a signed-in user).
const node = (id: number, name: string) => ({ id, name, memory: Math.round(0.4 * GB), status: "ready" }) as PiNode;
const nodes = [node(1, "alpha"), node(2, "bravo"), node(3, "charlie")];
const project = PROJECTS.find((p) => p.id === "web-db")!;

describe("dropTarget", () => {
  const el = (attr: string | null) => {
    const d = document.createElement("div");
    if (attr !== null) d.setAttribute("data-drop", attr);
    const inner = document.createElement("span");
    d.appendChild(inner);
    return inner;
  };
  it("reads a node, the tray, or nothing from what is under the pointer", () => {
    expect(dropTarget([el(null), el("2")])).toBe(2);
    expect(dropTarget([el("auto")])).toBe("auto");
    expect(dropTarget([el(null)])).toBeUndefined();
    expect(dropTarget([el("x1")])).toBeUndefined();
    expect(dropTarget([])).toBeUndefined();
  });
});

let host: HTMLDivElement;
let root: Root;
let under: Element[];
beforeEach(() => {
  under = [];
  (document as unknown as { elementsFromPoint: () => Element[] }).elementsFromPoint = () => under;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(<PlacementPicker project={project} nodes={nodes} clusters={[]} />));
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

const fire = (el: Element, type: string, x: number, y: number) => act(() => { el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y })); });
const card = (name: string) => host.querySelector(`[aria-label="Node ${name}"]`)!;
const tray = () => host.querySelector('[aria-label="No node yet"]')!;
const chip = (label: string) => host.querySelector(`[aria-label^="${label}"]`)!;
const selectValue = (label: string) => (host.querySelector(`select[aria-label="${label}"]`) as HTMLSelectElement).value;
/** Drags a part from where it is to a drop target, the way a pointer does: down, a long move, up over the target. */
const drag = (part: Element, to: Element) => { under = [to]; fire(part, "pointerdown", 10, 10); fire(part, "pointermove", 120, 80); fire(part, "pointerup", 120, 80); };

describe("placing a project's parts by dragging them onto nodes", () => {
  it("shows every node and each part on the node it is placed on", () => {
    for (const n of nodes) expect(card(n.name)).not.toBeNull();
    expect(host.querySelectorAll('[aria-label^="web server"], [aria-label^="database"]')).toHaveLength(2);
  });

  it("pins a part to the node it is dropped on, and the list below shows the same choice", () => {
    expect(selectValue("Node for web server 1")).toBe(""); // nothing is pinned until a part is moved
    drag(chip("web server"), card("bravo"));
    expect(selectValue("Node for web server 1")).toBe("2");
    expect(card("bravo").querySelector('[aria-label^="web server"]')).not.toBeNull();
  });

  it("moves a part to another node and shows it there", () => {
    drag(chip("database"), card("charlie"));
    expect(card("charlie").querySelector('[aria-label^="database"]')).not.toBeNull();
    expect(selectValue("Node for database 2")).toBe("3");
  });

  it("lets the page choose again when a part is dropped on the tray", () => {
    drag(chip("database"), card("bravo"));
    expect(selectValue("Node for database 2")).toBe("2");
    drag(chip("database"), tray());
    expect(selectValue("Node for database 2")).toBe("");
  });

  it("treats a click, or a drop over nothing, as no move", () => {
    under = [card("charlie")];
    fire(chip("database"), "pointerdown", 10, 10);
    fire(chip("database"), "pointerup", 11, 10); // barely moved: a click
    expect(selectValue("Node for database 2")).toBe("");
    drag(chip("database"), document.createElement("div")); // dropped on nothing
    expect(selectValue("Node for database 2")).toBe("");
  });
});
