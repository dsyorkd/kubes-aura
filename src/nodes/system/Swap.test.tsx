import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { SwapResponse } from "@/api/hooks";
import { SwapView, kbText, swapCreateRequest, swapKind, swapRemoveRequest } from "./Swap";

const data: SwapResponse = {
  memory_kb: 4_000_000, available_kb: 2_000_000, can_change: true, fs_type: "ext4", free_bytes: 20_000_000_000,
  devices: [{ name: "/dev/zram0", zram: true, size_kb: 1000, used_kb: 0, priority: 100 }, { name: "/var/lib/pi-controller/swap", kind: "file", size_kb: 1_048_576, used_kb: 10, ours: true }],
  saved: [{ spec: "/var/lib/pi-controller/swap", ours: true }],
};
const html = (d: SwapResponse) => renderToString(<QueryClientProvider client={new QueryClient()}><SwapView nodeId={1} data={d} /></QueryClientProvider>);

describe("swap", () => {
  it("builds a create request only for a whole number of megabytes in range", () => {
    expect(swapCreateRequest(" 512 ")).toEqual({ kind: "swap", swap_action: "create_file", swap_mb: 512 });
    expect(swapCreateRequest("63")).toBeNull();
    expect(swapCreateRequest("1.5")).toBeNull();
    expect(swapCreateRequest("-5")).toBeNull();
    expect(swapCreateRequest("")).toBeNull();
    expect(swapCreateRequest("99999999")).toBeNull();
    expect(swapRemoveRequest()).toEqual({ kind: "swap", swap_action: "remove_file" });
  });
  it("words sizes and kinds, and does not call a missing size zero", () => {
    expect(kbText(undefined)).toBe("unknown");
    expect(kbText(1024)).toContain("MB");
    expect(swapKind({ zram: true })).toBe("compressed memory");
    expect(swapKind({ kind: "partition" })).toBe("partition");
    expect(swapKind({ kind: "file" })).toBe("file");
  });
  it("shows a swap area the node reports without used_kb as nothing used, not unknown", () => {
    const h = html({ ...data, devices: [{ name: "/var/lib/pi-controller/swap", kind: "file", size_kb: 1_048_576, ours: true }] });
    expect(h).not.toContain("unknown used");
    expect(h).toContain("0 B");
    expect(kbText(0)).toBe("0 B");
  });
  it("lists the areas, marks the file made here and offers only to take it away", () => {
    const h = html(data);
    expect(h).toContain("/dev/zram0");
    expect(h).toContain("made here");
    expect(h).toContain("Take it away");
    expect(h).not.toContain("Size in megabytes");
  });
  it("offers a size box when no file was made here, and nothing when swap cannot change", () => {
    const h = html({ ...data, devices: [], saved: [] });
    expect(h).toContain("no swap in use");
    expect(h).toContain("Size in megabytes");
    const ro = html({ ...data, can_change: false, netboot: true });
    expect(ro).toContain("starts from the network");
    expect(ro).not.toContain("Size in megabytes");
  });
  it("treats a missing can_change as false and shows a missing priority as 0", () => {
    const h = html({ devices: [{ name: "/swapfile", kind: "file", size_kb: 1024 }] });
    expect(h).not.toContain("Size in megabytes");
    expect(h).toContain("priority 0");
  });
});
