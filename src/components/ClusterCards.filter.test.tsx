// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Cluster } from "@/api/types";
import ClusterCards from "./ClusterCards";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const clusters = [
  { id: 1, name: "lab-ha", description: "three servers and an amd64 worker", status: "active", version: "v1.34.1", ha: true, master_endpoint: "" },
  { id: 2, name: "zero-edge", description: "", status: "failed", version: "v1.34.1", master_endpoint: "" },
  { id: 3, name: "amd-test", description: "", status: "provisioning", version: "", master_endpoint: "" },
] as Cluster[];

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(<MemoryRouter><ClusterCards clusters={clusters} members={undefined} /></MemoryRouter>));
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

const shown = () => [...host.querySelectorAll("ul.grid li a")].map((a) => a.querySelector(".font-medium")?.textContent);
const type = (text: string) => {
  const input = host.querySelector<HTMLInputElement>("input[type=search]")!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text); // React listens for the value setter
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const pick = (label: string) => {
  const b = [...host.querySelectorAll("button")].find((x) => x.textContent === label);
  act(() => { b!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  return b!;
};

describe("searching and filtering the cluster cards", () => {
  it("shows every cluster to begin with", () => {
    expect(shown()).toEqual(["lab-ha", "zero-edge", "amd-test"]);
    expect(host.querySelector('button[aria-pressed="true"]')?.textContent).toBe("All");
  });

  it("narrows by what is typed, across name and description", () => {
    type("zero");
    expect(shown()).toEqual(["zero-edge"]);
    type("amd64 worker"); // only words in the description of lab-ha; every word must match
    expect(shown()).toEqual(["lab-ha"]);
    type("amd");
    expect(shown()).toEqual(["lab-ha", "amd-test"]);
  });

  it("filters by state with each button and marks the chosen one", () => {
    expect(pick("Healthy").getAttribute("aria-pressed")).toBe("true");
    expect(shown()).toEqual(["lab-ha"]);
    pick("Starting");
    expect(shown()).toEqual(["amd-test"]);
    pick("Needs a look");
    expect(shown()).toEqual(["zero-edge"]);
    pick("All");
    expect(shown()).toHaveLength(3);
  });

  it("combines search and state, and says so when nothing matches", () => {
    pick("Healthy");
    type("zero");
    expect(shown()).toEqual([]);
    expect(host.textContent).toContain("No clusters match.");
    type("");
    expect(shown()).toEqual(["lab-ha"]);
  });
});
