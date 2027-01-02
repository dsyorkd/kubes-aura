// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import type { AccountsResponse, DevicesResponse, JobsResponse } from "@/api/hooks";
import { UnsavedScope, hasUnsavedEdits } from "@/guard/UnsavedChanges";
import { AccountsView } from "./Accounts";
import { DevicesView } from "./Devices";
import { JobsView } from "./Jobs";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const cleanups: (() => void)[] = [];
afterEach(() => { cleanups.splice(0).forEach((f) => f()); });

async function show(node: React.ReactNode) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => { root.render(<QueryClientProvider client={new QueryClient()}><UnsavedScope>{node}</UnsavedScope></QueryClientProvider>); });
  cleanups.push(() => { act(() => root.unmount()); host.remove(); });
  return host;
}
const type = (el: HTMLInputElement, value: string) => act(async () => {
  el.focus();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
});
const pick = (el: HTMLSelectElement, value: string) => act(async () => {
  el.focus();
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, value);
  el.dispatchEvent(new Event("change", { bubbles: true }));
});
const within = (host: HTMLElement, cardTitle: string) => [...host.querySelectorAll("section")].find((s) => s.textContent?.startsWith(cardTitle)) as HTMLElement;
const visibleRows = (root: HTMLElement) => [...root.querySelectorAll("tbody tr")].map((r) => r.textContent);

const jobs: JobsResponse = {
  timers_known: true, cron_known: true,
  timers: [
    { unit: "apt-daily.timer", activates: "apt-daily.service", description: "Daily apt download", enabled: "enabled", active: "active", next_unix: 1_900_000_000, last_unix: 1_800_000_000 },
    { unit: "fstrim.timer", activates: "fstrim.service", description: "Discard unused blocks", enabled: "enabled", active: "active", next_unix: 1_850_000_000, last_unix: 1_800_000_000 },
    { unit: "old.timer", activates: "old.service", enabled: "disabled", active: "inactive" },
  ],
  cron: [
    { schedule: "0 3 * * *", user: "root", command: "/usr/local/bin/backup", file: "/etc/crontab", line: 12 },
    { schedule: "*/5 * * * *", user: "pi", command: "/home/pi/poll.sh", file: "/var/spool/cron/pi", line: 1, user_crontab: true },
  ],
};

describe("scheduled jobs tables", () => {
  it("search, filter and sort the timers and the cron jobs, and none of it counts as an unsaved edit", async () => {
    const host = await show(<JobsView data={jobs} />);
    const timers = within(host, "systemd timers");
    expect(visibleRows(timers)).toHaveLength(3);
    expect(visibleRows(timers)[0]).toContain("fstrim.timer"); // soonest next run first
    await type(timers.querySelector('input[aria-label="Search"]') as HTMLInputElement, "apt");
    expect(visibleRows(timers)).toHaveLength(1);
    expect(visibleRows(timers)[0]).toContain("Daily apt download");
    await type(timers.querySelector('input[aria-label="Search"]') as HTMLInputElement, "");
    await pick(timers.querySelector('select[aria-label="State"]') as HTMLSelectElement, "off");
    expect(visibleRows(timers)).toHaveLength(1);
    expect(visibleRows(timers)[0]).toContain("old.timer");
    expect(visibleRows(timers)[0]).toContain("none"); // no next run is said in words
    expect(hasUnsavedEdits()).toBe(false);

    const cron = within(host, "cron");
    await pick(cron.querySelector('select[aria-label="User"]') as HTMLSelectElement, "pi");
    expect(visibleRows(cron)).toHaveLength(1);
    expect(visibleRows(cron)[0]).toContain("/home/pi/poll.sh");
  });
});

const devices: DevicesResponse = {
  usb_known: true, pci_known: true,
  usb: [
    { path: "1-1", vendor_id: "1d6b", product_id: "0002", manufacturer: "Linux Foundation", product: "2.0 root hub", speed: "480", device_class: "hub", driver: "hub" },
    { path: "1-2", vendor_id: "0781", product_id: "5581", manufacturer: "SanDisk", product: "Ultra", speed: "5000", device_class: "mass storage", driver: "usb-storage" },
    { path: "1-3", vendor_id: "10c4", product_id: "ea60", product: "CP2102 serial", speed: "12", device_class: "vendor specific" },
  ],
  pci: [
    { address: "0000:00:00.0", vendor_name: "Broadcom", device_name: "BCM2712 PCIe bridge", class_name: "PCI bridge", driver: "pcieport" },
    { address: "0001:01:00.0", vendor_name: "Raspberry Pi", device_name: "RP1 I/O controller", class_name: "Non-VGA unclassified device" },
  ],
};

describe("devices tables", () => {
  it("search and filter the USB and PCI devices by class and driver", async () => {
    const host = await show(<DevicesView data={devices} />);
    const usb = within(host, "USB devices");
    expect(visibleRows(usb)).toHaveLength(3);
    await type(usb.querySelector('input[aria-label="Search"]') as HTMLInputElement, "sandisk");
    expect(visibleRows(usb)).toHaveLength(1);
    await type(usb.querySelector('input[aria-label="Search"]') as HTMLInputElement, "");
    await pick(usb.querySelector('select[aria-label="Driver"]') as HTMLSelectElement, "none");
    expect(visibleRows(usb)).toHaveLength(1);
    expect(visibleRows(usb)[0]).toContain("CP2102 serial"); // a device with no driver is found by asking for none

    const pci = within(host, "PCI devices");
    await pick(pci.querySelector('select[aria-label="Driver"]') as HTMLSelectElement, "none");
    expect(visibleRows(pci)).toHaveLength(1);
    expect(visibleRows(pci)[0]).toContain("RP1 I/O controller");
    expect(visibleRows(pci)[0]).toContain("no driver");
    expect(hasUnsavedEdits()).toBe(false);
  });
});

describe("users list", () => {
  const data: AccountsResponse = {
    known: true, can_change: true, sudo_group: "sudo", shells: ["/bin/bash", "/usr/sbin/nologin"],
    users: [
      { name: "root", uid: 0, shell: "/bin/bash", groups: ["root"], password: "locked", login: true },
      { name: "ana", uid: 1000, comment: "Ana Lyst", shell: "/bin/bash", groups: ["ana", "sudo"], password: "none", login: true, sudo: true },
      { name: "olga", uid: 1001, shell: "/bin/bash", groups: ["olga"], password: "set", login: true, disabled: true },
      { name: "daemon", uid: 1, shell: "/usr/sbin/nologin", groups: ["daemon"], password: "locked", system: true },
    ],
    groups: [],
  };
  const rows = (host: HTMLElement) => [...host.querySelectorAll('[data-testid^="user-"]:not([hidden])')].map((r) => r.getAttribute("data-testid"));

  it("opens in the node's order, then searches by name, comment or group and filters by state", async () => {
    const host = await show(<AccountsView nodeId={1} data={data} />);
    expect(rows(host)).toEqual(["user-root", "user-daemon", "user-ana", "user-olga"]); // by user id
    const card = within(host, "Users");
    await type(card.querySelector('input[aria-label="Search"]') as HTMLInputElement, "sudo");
    expect(rows(host)).toEqual(["user-ana"]);
    await type(card.querySelector('input[aria-label="Search"]') as HTMLInputElement, "");
    await pick(card.querySelector('select[aria-label="State"]') as HTMLSelectElement, "disabled");
    expect(rows(host)).toEqual(["user-olga"]);
    expect(hasUnsavedEdits()).toBe(false);
  });

  it("keeps text typed into a user's row when a search or filter hides the row, and still asks before leaving", async () => {
    const host = await show(<AccountsView nodeId={1} data={data} />);
    const card = within(host, "Users");
    const groupField = (name: string) => host.querySelector(`[data-testid="user-${name}"] input[placeholder="group"]`) as HTMLInputElement;
    await type(groupField("ana"), "devs");
    expect(hasUnsavedEdits()).toBe(true);

    await type(card.querySelector('input[aria-label="Search"]') as HTMLInputElement, "olga"); // ana's row leaves the list
    expect(rows(host)).toEqual(["user-olga"]);
    expect(groupField("ana")).not.toBeNull(); // still mounted, only hidden
    expect(groupField("ana").value).toBe("devs");
    expect(hasUnsavedEdits()).toBe(true); // leaving the page still asks

    await type(card.querySelector('input[aria-label="Search"]') as HTMLInputElement, "");
    expect(rows(host)).toContain("user-ana");
    expect(groupField("ana").value).toBe("devs"); // back, with the text still in it

    await pick(card.querySelector('select[aria-label="State"]') as HTMLSelectElement, "system"); // a filter hides it too
    expect(rows(host)).toEqual(["user-daemon"]);
    expect(groupField("ana").value).toBe("devs");
  });
});
