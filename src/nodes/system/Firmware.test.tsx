import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FirmwareResponse } from "@/api/hooks";
import { FirmwareView, bootloaderVerdict, channelRequest, otherChannel, platformText, stageRequest, stagedText } from "./Firmware";

const pi: FirmwareResponse = {
  platform: "raspberry-pi", model: "Raspberry Pi 5 Model B", throttle_known: true, under_voltage_seen: true,
  pi: { installed: true, known: true, update_available: true, current: "2024-01-05", latest: "2024-09-23", release: "default" },
};
const x86: FirmwareResponse = {
  platform: "x86-uefi", efi: true, vendor: "Example Corp", bios_vendor: "ACME", bios_version: "1.2.3", bios_date: "03/04/2024",
  fwupd_installed: true, fwupd_known: true, devices: [{ id: "a", name: "System Firmware", version: "1.2.3", updatable: true, update_version: "1.3.0", update_summary: "Fixes a boot bug" }],
};

describe("firmware", () => {
  it("names the platform in words", () => {
    expect(platformText("x86-uefi")).toBe("x86 with UEFI");
    expect(platformText(undefined)).toBe("unrecognised platform");
  });
  it("shows a Pi bootloader with its update and the power history, and no fwupd card without fwupd", () => {
    const h = renderToString(<FirmwareView data={pi} />);
    expect(h).toContain("Raspberry Pi 5");
    expect(h).toContain("A newer bootloader is available");
    expect(h).toContain("Under-voltage has happened");
    expect(h).not.toContain("fwupd");
    expect(h).toContain("Nothing is flashed from here");
  });
  it("shows an x86 board with its BIOS and the updates fwupd offers", () => {
    const h = renderToString(<FirmwareView data={x86} />);
    expect(h).toContain("ACME");
    expect(h).toContain("Booted with UEFI");
    expect(h).toContain("update 1.3.0 available");
    expect(h).toContain("Fixes a boot bug");
  });
  it("treats missing flags as false and says so", () => {
    const h = renderToString(<FirmwareView data={{ platform: "x86-bios" }} />);
    expect(h).toContain("fwupd is not installed");
    expect(h).toContain("legacy BIOS");
    const p = renderToString(<FirmwareView data={{ platform: "raspberry-pi", pi: { installed: true, detail: "no answer" } }} />);
    expect(p).toContain("no answer");
    expect(renderToString(<FirmwareView data={{ platform: "raspberry-pi", pi: {} }} />)).toContain("rpi-eeprom");
  });
  it("says up to date only when both versions are known", () => {
    expect(bootloaderVerdict({ current: "a", latest: "a" })).toBe("The bootloader is up to date.");
    expect(bootloaderVerdict({ current: "a" })).toContain("Could not tell");
    expect(bootloaderVerdict({ latest: "a" })).toContain("Could not tell");
    expect(bootloaderVerdict({ current: "a", latest: "b", update_available: true })).toContain("newer bootloader is available");
    const h = renderToString(<FirmwareView data={{ platform: "raspberry-pi", pi: { installed: true, known: true, current: "2024-01-05" } }} />);
    expect(h).toContain("Could not tell whether a newer bootloader exists");
    expect(h).not.toContain("is up to date");
  });
  it("explains that a device without an update line has none on offer", () => {
    expect(renderToString(<FirmwareView data={x86} />)).toContain("No line under a device means fwupd offers no update for it.");
  });
  it("offers the other channel only when the node reports default or latest, and only when it knows the node", () => {
    expect(otherChannel("default")).toBe("latest");
    expect(otherChannel("latest")).toBe("default");
    expect(otherChannel("critical")).toBeNull();
    expect(otherChannel(undefined)).toBeNull();
    expect(channelRequest("latest")).toEqual({ kind: "firmware", firmware_action: "set_channel", firmware_channel: "latest", ack_risk: undefined });
    expect(channelRequest("latest", true).ack_risk).toBe(true);
    const wrap = (n?: number, d: FirmwareResponse = pi) => renderToString(<QueryClientProvider client={new QueryClient()}><FirmwareView data={d} nodeId={n} /></QueryClientProvider>);
    expect(wrap(1)).toContain("Use the latest channel");
    expect(wrap(undefined)).not.toContain("Use the latest channel");
    expect(wrap(1, { ...pi, pi: { ...pi.pi, release: "latest" } })).toContain("Use the default channel");
    expect(wrap(1, { ...pi, pi: { ...pi.pi, release: "critical" } })).toContain("not switched from here");
  });
  it("builds the stage and cancel requests, and ticks only when asked to", () => {
    expect(stageRequest("stage")).toEqual({ kind: "firmware", firmware_action: "stage", ack_risk: undefined });
    expect(stageRequest("stage", true).ack_risk).toBe(true);
    expect(stageRequest("cancel").firmware_action).toBe("cancel");
  });
  it("says what a staged, an offered and a flash-at-once node means, in the person's words", () => {
    expect(stagedText({ staged: true })).toContain("restart this node yourself");
    expect(stagedText({ staged: true })).toContain("cancel it");
    expect(stagedText({ update_available: true })).toContain("Nothing is flashed until you restart");
    expect(stagedText({ update_available: true, immediate_update: true })).toContain("flash at once");
    expect(stagedText({})).toBe("");
  });
  it("shows the staging controls only on a node page and not in the read-only view", () => {
    const staged = { ...pi, pi: { ...pi.pi, staged: true } };
    const h = renderToString(<QueryClientProvider client={new QueryClient()}><FirmwareView data={staged} nodeId={1} /></QueryClientProvider>);
    expect(h).toContain("Cancel the staged update");
    const o = renderToString(<QueryClientProvider client={new QueryClient()}><FirmwareView data={pi} nodeId={1} /></QueryClientProvider>);
    expect(o).toContain("Stage the update");
    expect(renderToString(<FirmwareView data={staged} />)).not.toContain("Cancel the staged update");
  });
});
