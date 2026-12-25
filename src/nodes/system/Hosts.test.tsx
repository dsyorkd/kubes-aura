import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { HostsResponse } from "@/api/hooks";
import { HostsView, hostsAddRequest, hostsLineNote, hostsRemoveRequest, splitNames } from "./Hosts";

const data: HostsResponse = {
  known: true, can_change: true, hostname: "node-1",
  entries: [
    { ip: "127.0.0.1", names: ["localhost"], line: 1, locked: true },
    { ip: "192.0.2.5", names: ["nas", "nas.lan"], line: 2, ours: true },
    { ip: "192.0.2.9", names: ["printer"], line: 3 },
  ],
};
const html = (d: HostsResponse) => renderToString(<QueryClientProvider client={new QueryClient()}><HostsView nodeId={1} data={d} /></QueryClientProvider>);

describe("hosts file", () => {
  it("cleans typed names and builds an add request only when there is something to add", () => {
    expect(splitNames(" nas, nas.lan  NAS ")).toEqual(["nas", "nas.lan"]);
    expect(hostsAddRequest(" 192.0.2.5 ", "nas nas.lan")).toEqual({ kind: "hosts", hosts_action: "add", hosts_ip: "192.0.2.5", hosts_names: ["nas", "nas.lan"] });
    expect(hostsAddRequest("", "nas")).toBeNull();
    expect(hostsAddRequest("192.0.2.5", "  ,  ")).toBeNull();
  });
  it("asks to remove a line by its address and names", () => {
    expect(hostsRemoveRequest({ ip: "192.0.2.5", names: ["nas"] })).toEqual({ kind: "hosts", hosts_action: "remove", hosts_ip: "192.0.2.5", hosts_names: ["nas"] });
    expect(hostsRemoveRequest({ ip: "192.0.2.5" }).hosts_names).toEqual([]);
  });
  it("explains why a line is left alone", () => {
    expect(hostsLineNote({ ip: "127.0.0.1", locked: true })).toContain("localhost");
    expect(hostsLineNote({ ip: "192.0.2.9" })).toContain("left alone");
    expect(hostsLineNote({ ip: "192.0.2.5", ours: true })).toBe("");
  });
  it("lists every line and offers Remove only for the one added here", () => {
    const h = html(data);
    expect(h).toContain("localhost");
    expect(h).toContain("nas.lan");
    expect(h).toContain("printer");
    expect(h).toContain("added here");
    expect((h.match(/Remove/g) ?? []).length).toBe(1);
    expect(h).toContain("Add a name");
  });
  it("shows no change controls when the file cannot be replaced or read", () => {
    const ro = html({ ...data, can_change: false });
    expect(ro).not.toContain("Remove");
    expect(ro).not.toContain("Add a name");
    expect(ro).toContain("not a plain file");
    expect(html({ known: false })).toContain("could not be read");
  });
  it("treats flags the node left out as false: nothing is known and nothing can be changed", () => {
    const h = html({});
    expect(h).toContain("could not be read");
    expect(h).not.toContain("Add a name");
    expect(html({ known: true, entries: [] })).not.toContain("Add a name");
  });
});
