// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Clusters from "./Clusters";

vi.mock("@/auth/AuthContext", () => ({ useAuth: () => ({ can: () => true }) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const cluster = { id: 7, name: "lab-ha", description: "three servers", status: "active", version: "v1.34.1+k3s1", ha: true, master_endpoint: "" };

let host: HTMLDivElement;
let root: Root;
let moves: string[];

beforeEach(() => {
  moves = [];
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  qc.setQueryData(["clusters"], { clusters: [cluster], total: 1 });
  qc.setQueryData(["nodes"], { nodes: [{ id: 1, role: "master", cluster_id: 7 }], total: 1 });
  const router = createMemoryRouter(
    [
      { path: "/clusters", element: <QueryClientProvider client={qc}><Clusters /></QueryClientProvider> },
      { path: "/clusters/:id", element: <p>Opened cluster page</p> },
    ],
    { initialEntries: ["/clusters"] },
  );
  router.subscribe((state) => { moves.push(state.location.pathname); }); // every navigation is counted, even two in one click
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(<RouterProvider router={router} />));
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const click = (el: Element | null | undefined) => {
  if (!el) throw new Error("nothing to click");
  act(() => { el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 })); });
};
const inCard = (text: string) => [...host.querySelectorAll("ul.grid li *")].find((e) => e.children.length === 0 && e.textContent === text);

describe("clicking a cluster in the Clusters list", () => {
  it("opens the cluster once from its name", () => {
    click(inCard("lab-ha"));
    expect(host.textContent).toContain("Opened cluster page");
    expect(moves).toEqual(["/clusters/7"]);
  });

  it("opens the cluster once from the version, a fact in the middle of the card", () => {
    click(inCard("v1.34.1+k3s1"));
    expect(host.textContent).toContain("Opened cluster page");
    expect(moves).toEqual(["/clusters/7"]);
  });

  it("opens the cluster once from an empty corner of the card", () => {
    click(host.querySelector("ul.grid li > *")); // the card itself, its padding and gaps, not any text in it
    expect(host.textContent).toContain("Opened cluster page");
    expect(moves).toEqual(["/clusters/7"]);
  });
});
