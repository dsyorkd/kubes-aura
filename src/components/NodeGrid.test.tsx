import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { PiNode } from "@/api/types";
import { statusCounts } from "@/lib/fleetState";
import NodeGrid from "./NodeGrid";
import { onOwnControl } from "./ui";

const mk = (id: number, status: string) => ({ id, name: `n${id}`, ip_address: "10.0.0.1", status, role: "worker", memory: 1, model: "m", last_seen: "" }) as unknown as PiNode;

describe("NodeGrid", () => {
  it("links each node and offers search and filters", () => {
    const out = renderToString(<MemoryRouter><NodeGrid nodes={[mk(7, "ready")]} /></MemoryRouter>);
    expect(out).toContain('href="/nodes/7"');
    expect(out).toContain('aria-label="Search"');
    expect(out.replace(/<!-- -->/g, "")).toContain("Status: any");
  });
});

describe("NodeGrid rows", () => {
  it("marks each row as clickable, and keeps the name a real link for the keyboard", () => {
    const out = renderToString(<MemoryRouter><NodeGrid nodes={[mk(7, "ready")]} /></MemoryRouter>);
    expect(out).toContain('<tr class="border-t border-slate-700/60 align-top cursor-pointer');
    expect(out).toContain('href="/nodes/7"');
  });
  it("leaves links, buttons and fields to do their own thing", () => {
    const inside = { closest: (sel: string) => (sel.includes("a,") ? {} : null) } as unknown as Element;
    const plain = { closest: () => null } as unknown as Element;
    expect(onOwnControl(inside)).toBe(true);
    expect(onOwnControl(plain)).toBe(false);
    expect(onOwnControl(null)).toBe(false);
  });
});

describe("NodeGrid status filter", () => {
  it("calls a node that has only joined available, like the rest of the UI", () => {
    const out = renderToString(<MemoryRouter><NodeGrid nodes={[mk(1, "discovered")]} /></MemoryRouter>);
    expect(out).toContain('<option value="available">');
    expect(out).not.toContain('<option value="discovered">');
  });
});

describe("statusCounts", () => {
  it("groups statuses and counts every node once", () => {
    const c = statusCounts([mk(1, "ready"), mk(2, "discovered"), mk(3, "provisioning"), mk(4, "failed"), mk(5, "not_ready")]);
    expect(c).toEqual({ ready: 1, available: 1, starting: 1, attention: 2 });
  });
});
