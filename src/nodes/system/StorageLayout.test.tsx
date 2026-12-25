import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { StorageLayout } from "@/api/hooks";
import { StorageLayoutView, raidProgressText, sizeText } from "./StorageLayout";

const data: StorageLayout = {
  disks: [
    { path: "/dev/mmcblk0", size_bytes: 32000000000, table: "dos", table_known: true, root_disk: true,
      partitions: [{ path: "/dev/mmcblk0p1", number: 1, size_bytes: 268435456, fstype: "vfat", fs_label: "bootfs", mountpoints: ["/boot/firmware"] }, { path: "/dev/mmcblk0p2", number: 2, size_bytes: 3072000000, fstype: "ext4", mountpoints: ["/"], used_by: ["swap"] }],
      free: [{ start_bytes: 3500000000, size_bytes: 28000000000 }] },
    { path: "/dev/sdb", size_bytes: 1000000000, note: "not read: the device reports its state as offline" },
  ],
  lvm_installed: true, lvm_known: true, vgs: [{ name: "vg0", size_bytes: 100000000000, free_bytes: 10000000000, pv_count: 1, lv_count: 1 }],
  pvs: [{ name: "/dev/sda2", vg: "vg0", size_bytes: 100000000000 }], lvs: [{ name: "root", vg: "vg0", size_bytes: 90000000000, kind: "linear", active: true, open: true, mountpoints: ["/data"] }],
  raid_known: true, raids: [{ name: "md0", level: "raid1", state: "active", size_bytes: 500000000000, degraded: true, sync_action: "recover", sync_percent: 42.5, members: [{ device: "/dev/sda1", state: "in_sync" }, { device: "/dev/sdb1", state: "spare" }] }],
  warnings: ["/dev/sdb: not read: the device reports its state as offline"],
};

describe("storage layout", () => {
  it("shows tables, partitions, what is mounted and used, and free space", () => {
    const h = renderToString(<StorageLayoutView data={data} />);
    expect(h).toContain("/dev/mmcblk0");
    expect(h).toContain("DOS partition table");
    expect(h).toContain("holds the root file system");
    expect(h).toContain("/boot/firmware");
    expect(h).toContain("bootfs");
    expect(h).toContain("swap");
    expect(h).toContain("Free space");
  });
  it("says a disk was not read instead of showing it as empty", () => {
    const h = renderToString(<StorageLayoutView data={data} />);
    expect(h).toContain("device reports its state as offline");
  });
  it("lists LVM groups, volumes and RAID arrays with members and progress", () => {
    const h = renderToString(<StorageLayoutView data={data} />);
    expect(h).toContain("Group vg0");
    expect(h).toContain("Volume vg0/root");
    expect(h).toContain("mounted at /data");
    expect(h).toContain("md0");
    expect(h).toContain("degraded");
    expect(h).toContain("recover 42.5%");
    expect(h).toContain("/dev/sdb1 (spare)");
  });
  it("tells a node without LVM or RAID in words", () => {
    const h = renderToString(<StorageLayoutView data={{ disks: [], lvm_installed: true }} />);
    expect(h).toContain("No disks were found");
    expect(h).toContain("so the LVM tools were not run");
    expect(h).toContain("does not show software RAID");
    expect(renderToString(<StorageLayoutView data={{ raid_known: true }} />)).toContain("No software RAID arrays");
    expect(renderToString(<StorageLayoutView data={{}} />)).toContain("LVM tools are not installed");
  });
  it("does not say LVM was not looked for when the node says it could not read it", () => {
    const read = renderToString(<StorageLayoutView data={{ lvm_installed: true, warnings: ["LVM: the tools did not answer in time"] }} />);
    expect(read).toContain("LVM was not read: see the note above");
    expect(read).not.toContain("so the LVM tools were not run");
    const unrelated = renderToString(<StorageLayoutView data={{ lvm_installed: true, warnings: ["/dev/sdb: not read"] }} />);
    expect(unrelated).toContain("so the LVM tools were not run");
  });
  it("treats missing numbers as zero", () => {
    expect(sizeText(undefined)).toBe("–");
    expect(raidProgressText({ sync_action: "resync" })).toBe("resync 0.0%");
    expect(raidProgressText({ sync_action: "idle", sync_percent: -1 })).toBe("");
    expect(raidProgressText({})).toBe("");
  });
});
