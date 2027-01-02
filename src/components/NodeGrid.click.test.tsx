// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PiNode } from "@/api/types";
import NodeGrid from "./NodeGrid";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const node = { id: 7, name: "alpha", ip_address: "10.0.0.7", status: "ready", role: "worker", memory: 1, model: "m", last_seen: "" } as unknown as PiNode;

let host: HTMLDivElement;
let root: Root;
let router: ReturnType<typeof createMemoryRouter>;
let moves: string[];

beforeEach(() => {
  moves = [];
  router = createMemoryRouter(
    [
      { path: "/nodes", element: <NodeGrid nodes={[node]} /> },
      { path: "/nodes/:id", element: <p>Opened node page</p> },
    ],
    { initialEntries: ["/nodes"] },
  );
  // Every navigation the router makes is counted, even two in one click.
  router.subscribe((state) => { moves.push(state.location.pathname); });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(<RouterProvider router={router} />));
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const click = (el: Element | null) => {
  if (!el) throw new Error("nothing to click");
  act(() => { el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 })); });
};

describe("clicking a node in the Nodes list", () => {
  it("opens the node from any cell of its row, not only the name", () => {
    const cells = host.querySelectorAll("tbody tr td");
    expect(cells.length).toBeGreaterThan(1);
    click(cells[cells.length - 1]); // the last cell, as a person clicking at the end of the row would
    expect(host.textContent).toContain("Opened node page");
    expect(moves).toEqual(["/nodes/7"]);
  });

  it("opens the node once when the name link itself is clicked", () => {
    click(host.querySelector("tbody a[href='/nodes/7']"));
    expect(host.textContent).toContain("Opened node page");
    expect(moves).toEqual(["/nodes/7"]);
  });

  it("leaves a button inside a row to its own action", () => {
    let pressed = 0;
    const row = host.querySelector("tbody tr");
    const button = document.createElement("button");
    button.addEventListener("click", () => { pressed += 1; });
    row?.querySelector("td")?.appendChild(button);
    click(button);
    expect(pressed).toBe(1);
    expect(host.textContent).not.toContain("Opened node page");
  });
});
