import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { SysctlResponse } from "@/api/hooks";
import { SysctlView, sysctlOverrideText, sysctlRemoveRequest, sysctlSetRequest, sysctlStanding } from "./Sysctl";

const data: SysctlResponse = {
  can_change: true,
  keys: [
    { key: "vm.swappiness", description: "How eagerly the kernel swaps", range: "0 to 100", live: "60", saved: "10", present: true, overridden_by: "/etc/sysctl.d/99-custom.conf", overridden_value: "30" },
    { key: "net.ipv6.conf.all.disable_ipv6", live: "0", present: true, risk: "Turning IPv6 off removes static IPv6 addresses too, and a roll back does not bring them back by itself." },
    { key: "vm.not_here", present: false },
  ],
  files: [{ path: "/etc/sysctl.d/90-pi-controller.conf", ours: true, settings: ["vm.swappiness = 10"] }],
};
const html = (d: SysctlResponse) => renderToString(<QueryClientProvider client={new QueryClient()}><SysctlView nodeId={1} data={d} /></QueryClientProvider>);

describe("kernel settings", () => {
  it("builds a set request, acknowledging a warning only when it was ticked", () => {
    expect(sysctlSetRequest("vm.swappiness", " 10 ", false, false)).toEqual({ kind: "sysctl", sysctl_action: "set", sysctl_key: "vm.swappiness", sysctl_value: "10", ack_risk: undefined, allow_netboot: undefined });
    expect(sysctlSetRequest("net.ipv6.conf.all.disable_ipv6", "1", true, true)).toMatchObject({ ack_risk: true, allow_netboot: true });
    expect(sysctlSetRequest("vm.swappiness", "  ", false, false)).toBeNull();
    expect(sysctlRemoveRequest("vm.swappiness")).toEqual({ kind: "sysctl", sysctl_action: "remove", sysctl_key: "vm.swappiness" });
  });
  it("says where a setting stands and when another file would win", () => {
    expect(sysctlStanding(data.keys![0])).toBe("Now 60, saved by Pi Controller as 10.");
    expect(sysctlStanding(data.keys![2])).toContain("does not have");
    expect(sysctlOverrideText(data.keys![0])).toContain("99-custom.conf sets it to 30");
    expect(sysctlOverrideText(data.keys![1])).toBe("");
  });
  it("shows every setting, the warning, the override and our file", () => {
    const t = html(data);
    expect(t).toContain("vm.swappiness");
    expect(t).toContain("Allowed: 0 to 100");
    expect(t).toContain("removes static IPv6 addresses too");
    expect(t).toContain("I read the warning above");
    expect(t).toContain("That file wins after a restart");
    expect(t).toContain("90-pi-controller.conf");
    expect(t).toContain("Stop saving");
  });
  it("offers no controls when the node says changes are not possible, and says why", () => {
    const t = html({ ...data, can_change: false, problem: "/etc/sysctl.d/90-pi-controller.conf exists and is not ours" });
    expect(t).toContain("is not ours");
    expect(t).not.toContain("Review");
  });
  it("asks about a network-booted node only for network settings", () => {
    const t = html({ ...data, netboot: true });
    expect(t.match(/starts over the network/g)?.length).toBe(1);
  });
});
