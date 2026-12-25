import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { StorageLayout, StoragePlan } from "@/api/hooks";
import { LvmChanges, emptyLvmForm, freePartitions, lvmAsk, lvmFormComplete, lvmMiB } from "./LvmChange";
import { StoragePlanView, planReady, planTicked } from "./StoragePlan";

const MIB = 1048576;
const wrap = (el: React.ReactElement) => <QueryClientProvider client={new QueryClient()}>{el}</QueryClientProvider>;
const data: StorageLayout = {
  lvm_installed: true, lvm_known: true,
  disks: [
    { path: "/dev/sda", root_disk: true, partitions: [{ path: "/dev/sda3", number: 3, size_bytes: 5 * MIB }] },
    { path: "/dev/sdb", partitions: [
      { path: "/dev/sdb1", number: 1, size_bytes: 100 * MIB },
      { path: "/dev/sdb2", number: 2, size_bytes: 100 * MIB, fstype: "ext4" },
      { path: "/dev/sdb3", number: 3, size_bytes: 100 * MIB, mountpoints: ["/mnt/x"] },
      { path: "/dev/sdb4", number: 4, size_bytes: 100 * MIB, used_by: ["md0"] },
      { path: "/dev/sdb5", number: 5, size_bytes: 100 * MIB, type_id: "21686148-6449-6E6F-744E-656564454649" },
    ] },
  ],
  vgs: [{ name: "datavg", size_bytes: 10 * MIB, free_bytes: 6 * MIB }],
  lvs: [{ vg: "datavg", name: "photos", size_bytes: 4 * MIB, kind: "linear" }, { vg: "datavg", name: "snap", size_bytes: MIB, kind: "snapshot" }, { vg: "other", name: "x", kind: "linear" }],
};
const plan: StoragePlan = { action: "createvg", summary: "Make volume group newvg", before: "not used", after: "a group", steps: ["pvcreate /dev/sdb1"], warnings: ["overwritten"], refusals: [], ids: ["/dev/sdb1: 100 MiB"], digest: "d1" };

describe("LVM changes", () => {
  it("offers only partitions that are free: no file system, no use, not on the system disk, not a boot partition", () => {
    expect(freePartitions(data).map((p) => p.path)).toEqual(["/dev/sdb1"]);
  });
  it("turns what was typed into whole MiB", () => {
    expect(lvmMiB("64")).toBe(64 * MIB);
    expect(Number.isNaN(lvmMiB("6.5"))).toBe(true);
    expect(Number.isNaN(lvmMiB(""))).toBe(true);
  });
  it("needs the parts of each action before a plan is asked for", () => {
    expect(lvmFormComplete({ ...emptyLvmForm("createvg"), vg: "v" })).toBe(false);
    expect(lvmFormComplete({ ...emptyLvmForm("createvg"), vg: "v", devices: ["/dev/sdb1"] })).toBe(true);
    expect(lvmFormComplete({ ...emptyLvmForm("createlv"), vg: "v", lv: "a" })).toBe(false);
    expect(lvmFormComplete({ ...emptyLvmForm("createlv"), vg: "v", lv: "a", sizeMiB: "0" })).toBe(false);
    expect(lvmFormComplete({ ...emptyLvmForm("createlv"), vg: "v", lv: "a", sizeMiB: "8" })).toBe(true);
    expect(lvmFormComplete({ ...emptyLvmForm("extendlv"), vg: "v", lv: "a", allFree: true })).toBe(true);
  });
  it("builds the ask for each action", () => {
    expect(lvmAsk({ ...emptyLvmForm("createvg"), vg: " v ", devices: ["/dev/sdb1"] })).toEqual({ action: "createvg", vg: "v", devices: ["/dev/sdb1"] });
    expect(lvmAsk({ ...emptyLvmForm("createlv"), vg: "v", lv: "a", sizeMiB: "8", fstype: "ext4" })).toEqual({ action: "createlv", vg: "v", lv: "a", size_bytes: 8 * MIB, fstype: "ext4" });
    expect(lvmAsk({ ...emptyLvmForm("createlv"), vg: "v", lv: "a", allFree: true })).toEqual({ action: "createlv", vg: "v", lv: "a", use_all_free: true });
    expect(lvmAsk({ ...emptyLvmForm("extendlv"), vg: "v", lv: "a", sizeMiB: "8", growFs: true })).toEqual({ action: "extendlv", vg: "v", lv: "a", size_bytes: 8 * MIB, grow_fs: true });
  });
  it("ties the tick to the plan it was given for", () => {
    expect(planTicked({ digest: "d1", ticked: true }, plan)).toBe(true);
    expect(planTicked({ digest: "other", ticked: true }, plan)).toBe(false);
    expect(planTicked(null, plan)).toBe(false);
    expect(planReady(plan, false)).toBe(false);
    expect(planReady(plan, true)).toBe(true);
    expect(planReady({ ...plan, refusals: ["the group holds the root file system"] }, true)).toBe(false);
  });
  it("shows the plan with the ids, steps and an unticked box, and no Apply when the node refuses", () => {
    const html = renderToString(<StoragePlanView plan={plan} tickText="I understand" onApply={() => {}} />);
    expect(html).toContain("Make volume group newvg");
    expect(html).toContain("/dev/sdb1: 100 MiB");
    expect(html).toContain("pvcreate /dev/sdb1");
    expect(html).toContain("overwritten");
    expect(html).toContain('aria-label="Confirm this change"');
    expect(html).not.toContain("checked");
    expect(html.indexOf("overwritten")).toBeLessThan(html.indexOf("pvcreate /dev/sdb1"));
    expect(html.indexOf("overwritten")).toBeLessThan(html.indexOf("/dev/sdb1: 100 MiB"));
    const refused = renderToString(<StoragePlanView plan={{ ...plan, refusals: ["it is mounted"] }} tickText="x" onApply={() => {}} />);
    expect(refused).toContain("it is mounted");
    expect(refused).not.toContain("Apply");
  });
  it("offers the buttons only where LVM is installed, and volume buttons only when a group exists", () => {
    const html = renderToString(wrap(<LvmChanges nodeId={1} data={data} />));
    expect(html).toContain("Make a group");
    expect(html).toContain("Make a volume larger");
    expect(renderToString(wrap(<LvmChanges nodeId={1} data={{ ...data, lvm_installed: false }} />))).toBe("");
    const none = renderToString(wrap(<LvmChanges nodeId={1} data={{ ...data, vgs: [] }} />));
    expect(none).toContain("Make a group");
    expect(none).not.toContain("Make a volume");
  });
});
