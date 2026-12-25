import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { StorageLayout } from "@/api/hooks";
import { RaidChanges, raidTick, emptyRaidForm, raidAsk, isRootArray, raidFormComplete, stoppable } from "./RaidChange";

const wrap = (el: React.ReactElement) => <QueryClientProvider client={new QueryClient()}>{el}</QueryClientProvider>;
const data: StorageLayout = {
  mdadm_installed: true, raid_known: true,
  disks: [{ path: "/dev/sdb", partitions: [{ path: "/dev/sdb1", number: 1, size_bytes: 1048576 }] }],
  raids: [
    { name: "md0", level: "raid1", members: [{ device: "/dev/sdd1", state: "in_sync" }, { device: "/dev/sde1", state: "in_sync" }] },
    { name: "md9", level: "raid1", mountpoints: ["/"], members: [{ device: "/dev/sdg1", state: "in_sync" }] },
    { name: "md1", level: "raid1", mountpoints: ["/data"], members: [{ device: "/dev/sdf1", state: "in_sync" }] },
  ],
};

describe("RAID changes", () => {
  it("needs the level's minimum of partitions and a name before a plan is asked for", () => {
    const f = emptyRaidForm("create");
    expect(raidFormComplete({ ...f, array: "data", devices: ["/dev/sdb1"] })).toBe(false);
    expect(raidFormComplete({ ...f, array: "data", devices: ["/dev/sdb1", "/dev/sdb2"] })).toBe(true);
    expect(raidFormComplete({ ...f, array: "data", level: "raid5", devices: ["/dev/sdb1", "/dev/sdb2"] })).toBe(false);
    expect(raidFormComplete({ ...f, array: " ", devices: ["/dev/sdb1", "/dev/sdb2"] })).toBe(false);
    expect(raidFormComplete(emptyRaidForm("addspare", "md0"))).toBe(false);
    expect(raidFormComplete({ ...emptyRaidForm("addspare", "md0"), device: "/dev/sdb1" })).toBe(true);
    expect(raidFormComplete(emptyRaidForm("stop", "md0"))).toBe(true);
    expect(raidFormComplete({ ...emptyRaidForm("replace", "md0"), device: "/dev/sdd1" })).toBe(false);
    expect(raidFormComplete({ ...emptyRaidForm("replace", "md0"), device: "/dev/sdd1", newDevice: "/dev/sdb1" })).toBe(true);
    expect(raidFormComplete(emptyRaidForm("saveconf", "md0"))).toBe(true);
  });
  it("builds the ask for each action", () => {
    expect(raidAsk({ ...emptyRaidForm("create"), array: " data ", level: "raid5", devices: ["/dev/a", "/dev/b", "/dev/c"] })).toEqual({ action: "create", array: "data", level: "raid5", devices: ["/dev/a", "/dev/b", "/dev/c"] });
    expect(raidAsk({ ...emptyRaidForm("remove", "md0"), device: "/dev/sdd1" })).toEqual({ action: "remove", array: "md0", device: "/dev/sdd1" });
    expect(raidAsk(emptyRaidForm("stop", "md0"))).toEqual({ action: "stop", array: "md0" });
    expect(raidAsk({ ...emptyRaidForm("replace", "md0"), device: "/dev/sdd1", newDevice: "/dev/sdb1" })).toEqual({ action: "replace", array: "md0", device: "/dev/sdd1", new_device: "/dev/sdb1" });
    expect(raidAsk(emptyRaidForm("saveconf", "md0"))).toEqual({ action: "saveconf", array: "md0" });
  });
  it("offers Stop only for an array nothing is mounted on", () => {
    expect(stoppable(data.raids![0])).toBe(true);
    expect(stoppable(data.raids![1])).toBe(false);
  });
  it("shows the buttons for each array and its members, and nothing where mdadm is not installed", () => {
    const html = renderToString(wrap(<RaidChanges nodeId={1} data={data} />));
    expect(html).toContain("Make an array");
    expect(html).toContain("Add a spare to md0");
    expect(html).toContain("Take /dev/sdd1 out of md0");
    expect(html).toContain("Stop md0");
    expect(html).toContain("Replace /dev/sdd1 in md0");
    expect(html).toContain("Save md0 in mdadm.conf");
    expect(html).not.toContain("Stop md1");
    expect(renderToString(wrap(<RaidChanges nodeId={1} data={{ ...data, mdadm_installed: false }} />))).toBe("");
  });
  it("offers nothing for the array the node runs from", () => {
    expect(isRootArray({ name: "md9", mountpoints: ["/boot", "/"] })).toBe(true);
    expect(isRootArray({ name: "md1", mountpoints: ["/data"] })).toBe(false);
    const h = renderToString(wrap(<RaidChanges nodeId={1} data={data} />));
    expect(h).not.toContain("md9");
    expect(h).not.toContain("/dev/sdg1");
    expect(h).toContain("Add a spare to md0");
  });
  it("says that a replaced member stays listed until it is taken out", () => {
    const h = renderToString(wrap(<RaidChanges nodeId={1} data={data} />));
    expect(h).toContain("Take /dev/sdd1 out of md0");
    expect(raidTick("replace")).toContain("only marked failed");
    expect(raidTick("replace")).toContain("Take out");
    expect(raidTick("replace")).not.toContain("taken out afterwards");
  });
});
