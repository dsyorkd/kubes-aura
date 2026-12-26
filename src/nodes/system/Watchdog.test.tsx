import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WatchdogCard, watchdogRemoveRequest, watchdogSetRequest, watchdogText } from "./Watchdog";

const wrap = (el: JSX.Element) => renderToString(<QueryClientProvider client={new QueryClient()}>{el}</QueryClientProvider>);

describe("watchdog", () => {
  it("builds a request only for a timeout the node would take", () => {
    expect(watchdogSetRequest("15")).toEqual({ kind: "watchdog", watchdog_action: "set", watchdog_seconds: 15, ack_risk: undefined });
    expect(watchdogSetRequest(" 30 ", true)).toMatchObject({ watchdog_seconds: 30, ack_risk: true });
    for (const bad of ["", "9", "0", "abc", "-5", "1.5", "3601", "99999"]) expect(watchdogSetRequest(bad), bad).toBeNull();
    expect(watchdogSetRequest("20", false, 15), "above the hardware's limit").toBeNull();
    expect(watchdogSetRequest("15", false, 15)).not.toBeNull();
    expect(watchdogRemoveRequest()).toEqual({ kind: "watchdog", watchdog_action: "remove" });
  });
  it("says what the watchdog is doing", () => {
    expect(watchdogText({ present: false })).toContain("no hardware watchdog");
    expect(watchdogText({ present: true, ours: true, set_seconds: 15, identity: "bcm2835" })).toBe("On (bcm2835): the node restarts itself after 15 seconds without an answer from the system.");
    expect(watchdogText({ present: true, active: true, timeout_seconds: 60 })).toContain("set by something else");
    expect(watchdogText({ present: true })).toContain("not running");
  });
  it("shows the form only where the watchdog can be changed, and never on a node that boots from the network", () => {
    const on = wrap(<WatchdogCard nodeId={1} info={{ present: true, can_change: true, max_seconds: 15 }} />);
    expect(on).toContain("Restart after");
    expect(on).toContain("10 to 15 seconds");
    expect(on).not.toContain("Remove");
    expect(wrap(<WatchdogCard nodeId={1} info={{ present: true, can_change: true, ours: true, set_seconds: 15 }} />)).toContain("Remove");
    const net = wrap(<WatchdogCard nodeId={1} netboot info={{ present: true, can_change: true }} />);
    expect(net).toContain("boots from the network");
    expect(net).not.toContain("Restart after");
    expect(wrap(<WatchdogCard nodeId={1} info={{ present: false }} />)).not.toContain("Restart after");
  });
});
