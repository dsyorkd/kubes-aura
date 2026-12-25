import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ModulesResponse } from "@/api/hooks";
import { ModulesView, moduleKey, moduleRequest, usedText } from "./Modules";

const data: ModulesResponse = {
  known: true, can_change: true,
  loaded: [{ name: "dummy", size_bytes: 16384 }, { name: "nf_tables", size_bytes: 262144, used_count: 12, used_by: ["nf_nat"] }],
  persisted: [{ name: "dummy", file: "/etc/modules-load.d/pi-controller.conf", ours: true }, { name: "i2c-dev", file: "/etc/modules" }],
};
const html = (d: ModulesResponse) => renderToString(<QueryClientProvider client={new QueryClient()}><ModulesView nodeId={1} data={d} /></QueryClientProvider>);

describe("kernel modules", () => {
  it("builds a request only for a plausible name, never one that starts with a dash", () => {
    expect(moduleRequest("load", " i2c-dev ")).toEqual({ kind: "module", module_action: "load", module_name: "i2c-dev" });
    expect(moduleRequest("load", "-r")).toBeNull();
    expect(moduleRequest("load", "--help")).toBeNull();
    expect(moduleRequest("load", "a b")).toBeNull();
    expect(moduleRequest("unload", "")).toBeNull();
    expect(moduleKey("Snd-Bcm2835")).toBe("snd_bcm2835");
  });
  it("words what uses a module, and a missing count is none", () => {
    expect(usedText({})).toBe("not used by anything");
    expect(usedText({ used_count: 1, used_by: ["x"] })).toBe("used 1 time by x");
    expect(usedText({ used_count: 12, used_by: ["a", "b"] })).toBe("used 12 times by a, b");
  });
  it("lists modules with their controls, and marks those kept from here", () => {
    const h = html(data);
    expect(h).toContain("nf_tables");
    expect(h).toContain("kept at start");
    expect(h).toContain("Stop keeping");
    expect(h).toContain("listed by someone else");
    expect(h).toContain("Load a module");
    expect((h.match(/Keep at start/g) ?? []).length).toBe(1);
  });
  it("shows no controls when the node cannot change modules, or says it could not read them", () => {
    const ro = html({ ...data, can_change: undefined });
    expect(ro).not.toContain("Unload");
    expect(ro).not.toContain("Load a module");
    expect(html({})).toContain("could not be read");
  });
});
