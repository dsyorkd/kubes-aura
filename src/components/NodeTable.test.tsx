import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { PiNode } from "@/api/types";
import NodeTable from "./NodeTable";

const node = { id: 7, name: "alpha", ip_address: "10.0.0.7", status: "discovered", role: "worker", memory: 1, model: "m", last_seen: "" } as unknown as PiNode;
const html = () => renderToString(<MemoryRouter><NodeTable nodes={[node]} /></MemoryRouter>);

describe("NodeTable", () => {
  it("keeps the name a real link, so the keyboard reaches it, and marks the row as clickable", () => {
    const out = html();
    expect(out).toContain('href="/nodes/7"');
    expect(out).toContain('<tr class="cursor-pointer');
  });
});
