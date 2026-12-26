import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RoutesCard, mtuRequest, routeAddRequest, routeDelRequest, routeText, settableInterfaces } from "./Routes";

describe("MTU and route requests", () => {
  it("builds an MTU request and refuses values the node would refuse", () => {
    expect(mtuRequest("eth0", "9000")).toEqual({ kind: "route", route_action: "mtu_set", route_dev: "eth0", route_mtu: 9000, ack_risk: undefined });
    expect(mtuRequest("eth0", "1500", true)).toMatchObject({ ack_risk: true });
    for (const bad of ["", "abc", "67", "65536", "-1", "1.5"]) expect(mtuRequest("eth0", bad), bad).toBeNull();
    expect(mtuRequest("", "1500")).toBeNull();
  });
  it("builds a route request, with the metric optional and capped at the kernel's range", () => {
    expect(routeAddRequest(" 10.20.0.0/16 ", "192.168.4.1", "eth0", "")).toMatchObject({ route_action: "route_add", route_dest: "10.20.0.0/16", route_via: "192.168.4.1", route_dev: "eth0", route_metric: undefined });
    expect(routeAddRequest("10.20.0.0/16", "192.168.4.1", "eth0", "4294967295")).toMatchObject({ route_metric: 4294967295 });
    expect(routeAddRequest("10.20.0.0/16", "192.168.4.1", "eth0", "4294967296")).toBeNull();
    expect(routeAddRequest("", "192.168.4.1", "eth0", "")).toBeNull();
    expect(routeAddRequest("10.20.0.0/16", "", "eth0", "")).toBeNull();
    expect(routeAddRequest("10.20.0.0/16", "192.168.4.1", "eth0", "x")).toBeNull();
  });
  it("removes exactly the listed route, always sending its metric", () => {
    expect(routeDelRequest({ dest: "10.20.0.0/16", gateway: "192.168.4.1", interface: "eth0" })).toMatchObject({ route_action: "route_del", route_metric: 0, route_via: "192.168.4.1", route_dev: "eth0" });
    expect(routeDelRequest({ dest: "10.20.0.0/16", gateway: "192.168.4.1", interface: "eth0", metric: 100 })).toMatchObject({ route_metric: 100 });
    expect(routeDelRequest({ dest: "10.20.0.0/16" })).toBeNull();
  });
  it("describes routes and leaves out the loopback", () => {
    expect(routeText({ dest: "10.20.0.0/16", gateway: "192.168.4.1", interface: "eth0", metric: 100 })).toBe("10.20.0.0/16 via 192.168.4.1 dev eth0 metric 100");
    expect(routeText({ dest: "192.168.4.0/24", interface: "eth0" })).toBe("192.168.4.0/24 on the link dev eth0");
    expect(settableInterfaces({ interfaces: [{ name: "lo" }, { name: "eth0" }] }).map((i) => i.name)).toEqual(["eth0"]);
  });
  it("renders a loading state without crashing", () => {
    const html = renderToString(<QueryClientProvider client={new QueryClient()}><RoutesCard nodeId={1} /></QueryClientProvider>);
    expect(html).toContain("MTU and routes");
  });
});
