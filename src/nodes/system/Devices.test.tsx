import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DevicesResponse } from "@/api/hooks";
import { DevicesView, pciTitle, usbTitle } from "./Devices";

const data: DevicesResponse = {
  usb_known: true, pci_known: true,
  usb: [{ path: "1-1.2", vendor_id: "0bda", product_id: "8153", manufacturer: "Realtek", product: "USB 10/100/1000 LAN", speed: "480", driver: "r8152" }, { path: "2-1", vendor_id: "1d6b", product_id: "0003" }],
  pci: [{ address: "0000:00:1f.2", vendor_id: "8086", device_id: "a102", class_name: "SATA controller", vendor_name: "Intel", device_name: "Sunrise Point SATA", driver: "ahci" }, { address: "0000:01:00.0", vendor_id: "1234", device_id: "abcd" }],
};

describe("devices", () => {
  it("names a device by its words, or by its ids when it has none", () => {
    expect(usbTitle(data.usb![0])).toBe("Realtek USB 10/100/1000 LAN");
    expect(usbTitle(data.usb![1])).toBe("1d6b:0003");
    expect(usbTitle({})).toBe("unnamed device");
    expect(pciTitle(data.pci![1])).toBe("1234:abcd");
  });
  it("lists both buses and says when a device has no driver", () => {
    const h = renderToString(<DevicesView data={data} />);
    expect(h).toContain("Realtek");
    expect(h).toContain("driver r8152");
    expect(h).toContain("0000:00:1f.2");
    expect(h).toContain("no driver");
    expect(h).not.toContain("cut short");
  });
  it("treats missing flags as false: a bus that was not read is said so", () => {
    const h = renderToString(<DevicesView data={{ usb: [], pci: [] }} />);
    expect(h).toContain("USB devices could not be read");
    expect(h).toContain("PCI devices could not be read");
  });
  it("says when a bus is empty, and that one of the lists was cut short", () => {
    const h = renderToString(<DevicesView data={{ usb_known: true, pci_known: true, truncated: true }} />);
    expect(h).toContain("No USB devices are plugged in");
    expect(h).toContain("no PCI devices");
    expect(h).toContain("One of the lists was cut short");
  });
  it("shows warnings and renders hostile text as plain text", () => {
    const h = renderToString(<DevicesView data={{ usb_known: true, pci_known: true, warnings: ["lspci is not installed"], usb: [{ product: "<img src=x onerror=alert(1)>" }] }} />);
    expect(h).toContain("lspci is not installed");
    expect(h).not.toContain("<img");
    expect(h).toContain("&lt;img");
  });
});
