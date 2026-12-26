import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PiNode } from "@/api/types";
import { TerminalHero } from "./TerminalHero";

const node = (id: number): PiNode => ({ id, name: `n${id}`, ip_address: "10.0.0.1", status: "discovered" }) as unknown as PiNode;

describe("TerminalHero", () => {
  it("counts one node as a node, not 1 nodes", () => {
    expect(renderToString(<TerminalHero nodes={[node(1)]} clusters={0} />)).toContain("1 node ·");
    expect(renderToString(<TerminalHero nodes={[node(1), node(2)]} clusters={0} />)).toContain("2 nodes ·");
  });
});
