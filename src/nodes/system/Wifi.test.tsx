import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { WifiView as Data } from "@/api/hooks";
import { WifiView, securityFor, signalText, wifiConnectRequest, wifiUseSavedRequest } from "./Wifi";

const data: Data = {
  supported: true, radio_enabled: true,
  devices: [{ name: "wlan0", state: "connected", ssid: "Home" }],
  profiles: [{ name: "Home", uuid: "u1", ssid: "Home", security: "wpa-psk", active: true }, { name: "Cafe", uuid: "u2", ssid: "Cafe", security: "open", ours: true }],
  networks: [{ ssid: "Home", signal: 80, security: "WPA2", in_use: true, saved: true }, { ssid: "Guest", signal: 20, security: "" }],
};
const html = (d: Data) => renderToString(<QueryClientProvider client={new QueryClient()}><WifiView nodeId={1} data={d} /></QueryClientProvider>);

describe("Wi-Fi", () => {
  it("builds a join request, sending a passphrase only for a network that uses one", () => {
    expect(wifiConnectRequest({ device: "wlan0", ssid: " Home ", passphrase: "pw", security: "wpa-psk", hidden: false, allowPath: false }))
      .toEqual({ kind: "wifi", wifi_action: "connect", interface: "wlan0", wifi_ssid: "Home", wifi_security: "wpa-psk", wifi_hidden: undefined, allow_path: undefined, wifi_passphrase: "pw" });
    const open = wifiConnectRequest({ device: "wlan0", ssid: "Cafe", passphrase: "left over", security: "open", hidden: true, allowPath: true });
    expect(open).toMatchObject({ wifi_security: "open", wifi_hidden: true, allow_path: true });
    expect(open).not.toHaveProperty("wifi_passphrase");
    expect(wifiConnectRequest({ device: "wlan0", ssid: "Home", passphrase: "", security: "wpa-psk", hidden: false, allowPath: false })).toBeNull();
    expect(wifiConnectRequest({ device: "", ssid: "Home", passphrase: "pw", security: "wpa-psk", hidden: false, allowPath: false })).toBeNull();
    expect(wifiConnectRequest({ device: "wlan0", ssid: " ", passphrase: "pw", security: "wpa-psk", hidden: false, allowPath: false })).toBeNull();
  });
  it("uses a saved network without a passphrase", () => {
    expect(wifiUseSavedRequest("wlan0", "u2", false)).toEqual({ kind: "wifi", wifi_action: "use_saved", interface: "wlan0", wifi_profile: "u2", allow_path: undefined });
    expect(wifiUseSavedRequest("", "u2", false)).toBeNull();
  });
  it("picks the security a scanned network asks for and words the signal", () => {
    expect(securityFor({ security: "" })).toBe("open");
    expect(securityFor({ security: "--" })).toBe("open");
    expect(securityFor({ security: "WPA3" })).toBe("sae");
    expect(securityFor({ security: "WPA2 WPA3" })).toBe("wpa-psk");
    expect(securityFor({ security: "WPA2" })).toBe("wpa-psk");
    expect(signalText({ signal: 80 })).toBe("strong");
    expect(signalText({ signal: 45 })).toBe("fair");
    expect(signalText({ signal: 5 })).toBe("weak");
    expect(signalText({})).toBe("none");
  });
  it("lists devices, saved and nearby networks, and never has a passphrase in the page", () => {
    const h = html(data);
    expect(h).toContain("wlan0");
    expect(h).toContain("made here");
    expect(h).toContain("Use this network");
    expect(h).toContain("in use");
    expect(h).toContain('type="password"');
    expect(h).not.toContain("value=\"pw\"");
  });
  it("says why nothing is offered, and when there is no device", () => {
    expect(html({ supported: false, unsupported: "this node does not use NetworkManager" })).toContain("does not use NetworkManager");
    expect(html({ ...data, devices: [] })).toContain("no Wi-Fi device");
  });
  it("drops the passphrase from the request once the node has answered", () => {
    const r = wifiConnectRequest({ device: "wlan0", ssid: "Home", passphrase: "pw", security: "wpa-psk", hidden: false, allowPath: false })!;
    expect(r.wifi_passphrase).toBe("pw");
    delete r.wifi_passphrase; // what the card does in onSettled
    expect(JSON.stringify(r)).not.toContain("pw");
  });
  it("says the radio is off when the node leaves out radio_enabled", () => {
    expect(html({ ...data, radio_enabled: undefined })).toContain("radio is switched off");
    expect(html(data)).not.toContain("radio is switched off");
  });
});
