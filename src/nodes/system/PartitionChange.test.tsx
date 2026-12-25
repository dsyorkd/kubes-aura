import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { partitionApplySettled, type PartitionPlan, type StorageDiskInfo } from "@/api/hooks";
import { ErrorState } from "@/components/ui";
import { PartitionChanges, PartitionPlanView, changeable, backupMaybeMisplaced, currentTypeChoice, removable, formComplete, growable, kernelNotice, mibToBytes, partitionApplyRequest, partitionAsk, partitionReady, tickFor } from "./PartitionChange";

const plan: PartitionPlan = {
  action: "add", disk: "/dev/sdb", name: "sdb", disk_size_bytes: 1000000000, model: "Test disk", serial: "SER-1", table: "gpt",
  summary: "Add a 64.0 MiB partition on /dev/sdb", before: "free space", after: "a new partition", steps: ["save the partition table", "sfdisk --no-reread --append /dev/sdb"],
  warnings: ["sdb1 on this disk is mounted: the table is written without asking the kernel to read it again"], refusals: [], ids: ["PTUUID=abc"], digest: "d1",
};
const disk: StorageDiskInfo = {
  path: "/dev/sdb", size_bytes: 1000000000, table: "gpt", table_known: true,
  partitions: [{ path: "/dev/sdb1", number: 1, size_bytes: 100000000, label: "first" }], free: [{ start_bytes: 200000000, size_bytes: 800000000 }],
};
const wrap = (el: React.ReactElement) => <QueryClientProvider client={new QueryClient()}>{el}</QueryClientProvider>;

describe("partition changes", () => {
  it("turns what was typed into whole MiB, and a blank into the rest of the gap", () => {
    expect(mibToBytes("64")).toBe(64 * 1048576);
    expect(mibToBytes("")).toBe(0);
    expect(Number.isNaN(mibToBytes("6.5"))).toBe(true);
    expect(Number.isNaN(mibToBytes("-1"))).toBe(true);
  });
  it("builds the ask for each action", () => {
    expect(partitionAsk("/dev/sdb", { action: "add", gapStart: 5, sizeMiB: "10", label: "x", typeId: "swap" })).toEqual({ action: "add", disk: "/dev/sdb", gap_start_bytes: 5, size_bytes: 10 * 1048576, label: "x", type_id: "swap" });
    expect(partitionAsk("/dev/sdb", { action: "label", number: 2, sizeMiB: "", label: "n", typeId: "linux" })).toEqual({ action: "label", disk: "/dev/sdb", number: 2, label: "n" });
    expect(partitionAsk("/dev/sdb", { action: "type", number: 2, sizeMiB: "", label: "", typeId: "data" })).toEqual({ action: "type", disk: "/dev/sdb", number: 2, type_id: "data" });
  });
  it("needs the parts of each action before a plan is asked for", () => {
    expect(formComplete({ action: "add", sizeMiB: "", label: "", typeId: "linux" })).toBe(false);
    expect(formComplete({ action: "add", gapStart: 0, sizeMiB: "x", label: "", typeId: "linux" })).toBe(false);
    expect(formComplete({ action: "add", gapStart: 0, sizeMiB: "", label: "", typeId: "linux" })).toBe(true);
    expect(formComplete({ action: "label", number: 1, sizeMiB: "", label: " ", typeId: "linux" })).toBe(false);
    expect(formComplete({ action: "type", number: 1, sizeMiB: "", label: "", typeId: "swap" })).toBe(true);
  });
  it("ties the tick to the plan it was given for", () => {
    expect(tickFor({ digest: "d1", ticked: true }, plan)).toBe(true);
    expect(tickFor({ digest: "other", ticked: true }, plan)).toBe(false);
    expect(tickFor(null, plan)).toBe(false);
    expect(partitionReady(plan, false)).toBe(false);
    expect(partitionReady(plan, true)).toBe(true);
    expect(partitionReady({ ...plan, refusals: ["the disk holds the system"] }, true)).toBe(false);
  });
  it("sends the serial, the world-wide name, the digest and the tick back with the ask", () => {
    const ask = partitionAsk("/dev/sdb", { action: "add", gapStart: 5, sizeMiB: "", label: "", typeId: "linux" });
    expect(partitionApplyRequest(ask, { ...plan, wwn: "w1" }, true)).toMatchObject({ action: "add", disk: "/dev/sdb", serial: "SER-1", wwn: "w1", plan_digest: "d1", ack: true });
  });
  it("shows the plan with the disk, its ids, the steps, the warnings and an unticked box", () => {
    const h = renderToString(<PartitionPlanView plan={plan} onApply={() => {}} />);
    expect(h).toContain("Add a 64.0 MiB partition");
    expect(h).toContain("Serial number:");
    expect(h).toContain("SER-1");
    expect(h).toContain("PTUUID=abc");
    expect(h).toContain("--no-reread");
    expect(h).toContain("is mounted");
    expect(h.indexOf("is mounted")).toBeLessThan(h.indexOf("--no-reread")); // the warning comes before the steps
    expect(h).toContain("This is the disk I mean: /dev/sdb, serial SER-1");
    expect(h).not.toContain("checked");
    expect(h).toMatch(/<button[^>]*disabled[^>]*>Apply/);
  });
  it("shows the refusals and no tick or Apply when the node refuses", () => {
    const h = renderToString(<PartitionPlanView plan={{ ...plan, refusals: ["the root file system is on this disk"] }} onApply={() => {}} />);
    expect(h).toContain("This is not changed from here");
    expect(h).toContain("the root file system is on this disk");
    expect(h).not.toContain("Confirm this disk");
    expect(h).not.toContain(">Apply<");
  });
  it("offers rename on a GPT disk only, a type for each partition and an add for each gap", () => {
    const h = renderToString(wrap(<PartitionChanges nodeId={1} disk={disk} />));
    expect(h).toContain("Rename 1");
    expect(h).toContain("Set type of 1");
    expect(h).toContain("free");
    expect(h).toContain("Nothing here touches the data in a partition");
    const dos = renderToString(wrap(<PartitionChanges nodeId={1} disk={{ ...disk, table: "dos" }} />));
    expect(dos).not.toContain("Rename 1");
    expect(dos).toContain("Set type of 1");
  });
  it("offers nothing for the disk the system runs from or a disk with no table", () => {
    expect(changeable({ ...disk, root_disk: true })).toBe(false);
    expect(changeable({ path: "/dev/sdc" })).toBe(false);
    expect(renderToString(wrap(<PartitionChanges nodeId={1} disk={{ ...disk, root_disk: true }} />))).toBe("");
  });
  it("starts a type change on the partition's current type, or on no choice when it is not known", () => {
    expect(currentTypeChoice("0FC63DAF-8483-4772-8E79-3D69D8477DE4")).toBe("linux");
    expect(currentTypeChoice("82")).toBe("swap");
    expect(currentTypeChoice("EBD0A0A2-B9E5-4433-87C0-68B6B72699C7")).toBe("data");
    expect(currentTypeChoice("c12a7328-f81f-11d2-ba4b-00a0c93ec93b")).toBe("");
    expect(currentTypeChoice(undefined)).toBe("");
    expect(formComplete({ action: "type", number: 1, sizeMiB: "", label: "", typeId: "" })).toBe(false);
  });
  it("tells the steps where the kernel has not taken the change from the others", () => {
    expect(kernelNotice("the kernel still has the old table for this disk because a partition of it is in use: the new name shows")).toBe(true);
    expect(kernelNotice("the kernel has a different partition with this number (sdb2: start 1, size 2 sectors)")).toBe(true);
    expect(kernelNotice("the kernel does not list the new partition (sdb2) yet: it is in the table")).toBe(true);
    expect(kernelNotice("could not tell whether the kernel lists the new partition")).toBe(true);
    expect(kernelNotice("the kernel lists the new partition (sdb2)")).toBe(false);
    expect(kernelNotice("read the table back: it is as planned")).toBe(false);
  });
  it("offers Grow only for the last partition with free space after it and a mounted ext or xfs file system", () => {
    const MIB = 1024 * 1024;
    const last = { path: "/dev/sdb2", number: 2, start_bytes: 10 * MIB, size_bytes: 20 * MIB, fstype: "ext4", mountpoints: ["/mnt/data"] };
    const first = { path: "/dev/sdb1", number: 1, start_bytes: MIB, size_bytes: 9 * MIB, fstype: "ext4", mountpoints: ["/boot"] };
    const d: StorageDiskInfo = { path: "/dev/sdb", table: "gpt", partitions: [first, last], free: [{ start_bytes: 30 * MIB, size_bytes: 50 * MIB }] };
    expect(growable(d, last)).toBe(true);
    expect(growable(d, first)).toBe(false);
    expect(growable({ ...d, free: [] }, last)).toBe(false);
    expect(growable({ ...d, free: [{ start_bytes: 31 * MIB, size_bytes: 50 * MIB }] }, last)).toBe(false);
    expect(growable(d, { ...last, mountpoints: [] })).toBe(false);
    expect(growable(d, { ...last, fstype: "btrfs" })).toBe(false);
    expect(growable({ ...d, free: [{ start_bytes: 30 * MIB, size_bytes: MIB / 2 }] }, last)).toBe(false);
    expect(formComplete({ action: "grow", number: 2, sizeMiB: "", label: "", typeId: "" })).toBe(true);
    expect(partitionAsk("/dev/sdb", { action: "grow", number: 2, sizeMiB: "", label: "", typeId: "" })).toEqual({ action: "grow", disk: "/dev/sdb", number: 2 });
  });
  it("says plainly on a grow plan that it cannot be undone", () => {
    const h = renderToString(<PartitionPlanView plan={{ ...plan, action: "grow", refusals: [] }} onApply={() => {}} />);
    expect(h).toContain("Growing a file system cannot be undone");
    expect(h).not.toContain("The data in the partitions is not touched");
  });
  it("asks for the tick to say growing the file system cannot be undone", () => {
    const h = renderToString(<PartitionPlanView plan={{ ...plan, action: "grow", refusals: [] }} onApply={() => {}} />);
    expect(h).toContain("This is the disk I mean: /dev/sdb");
    expect(h).toContain("I understand that growing the file system cannot be undone");
    expect(renderToString(<PartitionPlanView plan={{ ...plan, refusals: [] }} onApply={() => {}} />)).not.toContain("cannot be undone");
  });
  it("shows the node's partly-done grow error as it is, and the layout is read again after any apply", () => {
    const msg = "the partition was made larger, but resize2fs failed (exit status 1: boom). The partition is now larger. The table as it was is saved in /var/lib/pi-agent/partition-tables/x.sfdisk";
    const h = renderToString(<ErrorState error={new Error(msg)} />);
    expect(h).toContain("the partition was made larger, but resize2fs failed");
    expect(h).toContain("The table as it was is saved in");
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, "invalidateQueries");
    void partitionApplySettled(qc, 7);
    expect(spy).toHaveBeenCalledWith({ queryKey: ["nodes", 7, "system"] });
  });
  it("offers the backup table move only for a GPT that stops well short of the end of the disk", () => {
    const MIB = 1024 * 1024;
    const d: StorageDiskInfo = { path: "/dev/sdb", table: "gpt", size_bytes: 512 * MIB, partitions: [{ number: 1, start_bytes: MIB, size_bytes: 32 * MIB }], free: [] };
    expect(backupMaybeMisplaced(d)).toBe(true);
    expect(backupMaybeMisplaced({ ...d, size_bytes: 34 * MIB })).toBe(false);
    expect(backupMaybeMisplaced({ ...d, free: [{ start_bytes: 33 * MIB, size_bytes: 478 * MIB }] })).toBe(false);
    expect(backupMaybeMisplaced({ ...d, table: "dos" })).toBe(false);
    expect(formComplete({ action: "movebackup", sizeMiB: "", label: "", typeId: "" })).toBe(true);
    expect(partitionAsk("/dev/sdb", { action: "movebackup", sizeMiB: "", label: "", typeId: "" })).toEqual({ action: "movebackup", disk: "/dev/sdb" });
    expect(renderToString(wrap(<PartitionChanges nodeId={1} disk={d} />))).toContain("Move backup table to the end");
  });
  it("offers Remove only for a partition that is not mounted or used, and the tick says it can no longer be reached", () => {
    expect(removable({ number: 2 })).toBe(true);
    expect(removable({ number: 2, mountpoints: ["/mnt/x"] })).toBe(false);
    expect(removable({ number: 2, used_by: ["md0"] })).toBe(false);
    for (const fstype of ["swap", "LVM2_member", "crypto_LUKS", "linux_raid_member"]) expect(removable({ number: 2, fstype })).toBe(false);
    expect(removable({ number: 1, type_id: "C12A7328-F81F-11D2-BA4B-00A0C93EC93B" })).toBe(false);
    expect(removable({ number: 1, type_id: "21686148-6449-6E6F-744E-656564454649" })).toBe(false);
    expect(removable({ number: 1, type_id: "ef" })).toBe(false);
    expect(removable({ number: 2, fstype: "ext4", type_id: "0fc63daf-8483-4772-8e79-3d69d8477de4" })).toBe(true);
    expect(formComplete({ action: "delete", number: 2, sizeMiB: "", label: "", typeId: "" })).toBe(true);
    expect(formComplete({ action: "delete", sizeMiB: "", label: "", typeId: "" })).toBe(false);
    expect(partitionAsk("/dev/sdb", { action: "delete", number: 2, sizeMiB: "", label: "", typeId: "" })).toEqual({ action: "delete", disk: "/dev/sdb", number: 2 });
    const h = renderToString(<PartitionPlanView plan={{ ...plan, action: "delete", refusals: [] }} onApply={() => {}} />);
    expect(h).toContain("I understand this partition will no longer be reachable through the table");
    expect(h).toContain("it can no longer be reached through the table");
    expect(h).not.toContain("The data in the partitions is not touched");
  });
});
