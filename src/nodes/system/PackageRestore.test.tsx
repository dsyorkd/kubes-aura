import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { RestorePoint } from "@/api/hooks";
import { RestorePointView, canGoBack, careNotes, chosenNames, heldByText, oldSourceText, restorable } from "./PackageRestore";

const point: RestorePoint = {
  ref: "rp-1767000000-12", package_manager: "apt", supported: true, bytes: 2048, created_at: "2026-12-29T01:00:00Z", pinned: true,
  entries: [
    { name: "curl", old_version: "7.88.1", new_version: "7.88.2", saved: true, source: "file", bytes: 2048 },
    { name: "libfoo1", old_version: "1.9", saved: true, source: "repo", not_saved_reason: "there is not enough free disk space to keep a copy" },
    { name: "oldthing", old_version: "3", saved: false, not_saved_reason: "the old version is not in the package cache or the repository" },
  ],
};
const html = (p: RestorePoint) => renderToString(<QueryClientProvider client={new QueryClient()}><ul><RestorePointView nodeId={1} point={p} /></ul></QueryClientProvider>);

describe("package restore points", () => {
  it("says where the installed version could be had again, and never calls a missing one fine", () => {
    expect(oldSourceText("saved")).toBe("a copy is kept on the node");
    expect(oldSourceText("cache")).toContain("cache");
    expect(oldSourceText("repo")).toContain("repository");
    expect(oldSourceText("none")).toBe("could not be put back");
    expect(oldSourceText("something new")).toBe("could not be put back");
    expect(canGoBack({ name: "a", installed_version: "1", old_source: "repo" })).toBe(true);
    expect(canGoBack({ name: "a", installed_version: "1", old_source: "none" })).toBe(false);
    expect(canGoBack({ name: "a", installed_version: "1", old_source: "future" })).toBe(false);
  });
  it("offers only the packages that can be put back, and sends only the ticked ones", () => {
    expect(restorable(point).map((e) => e.name)).toEqual(["curl", "libfoo1"]);
    expect(chosenNames(point, {})).toEqual([]);
    expect(chosenNames(point, { curl: true, oldthing: true })).toEqual(["curl"]);
    expect(chosenNames(point, { curl: true, libfoo1: true })).toEqual(["curl", "libfoo1"]);
  });
  it("warns about kernel, firmware and packages that change their data", () => {
    expect(careNotes({})).toEqual([]);
    expect(careNotes({ kernel_or_firmware: true })[0]).toContain("how the node starts");
    expect(careNotes({ migrates_data: true })[0]).toContain("does not undo");
    expect(careNotes({ kernel_or_firmware: true, migrates_data: true })).toHaveLength(2);
  });
  it("lists a restore point with its checkboxes only for what can be put back", () => {
    const h = html(point);
    expect(h).toContain("rp-1767000000-12");
    expect(h).toContain("held by a rollout");
    expect(h).toContain("Put curl back");
    expect(h).toContain("Put libfoo1 back");
    expect(h).not.toContain("Put oldthing back");
    expect(h).toContain("cannot be put back: the old version is not in the package cache or the repository");
    expect(h).toContain("copy kept");
    expect(h).toContain("from the repository");
    expect(h).toContain("no copy kept: there is not enough free disk space");
    expect(h).toContain("upgrade was 7.88.2");
    expect(h).toContain("Review going back");
  });
  it("offers no way back when nothing in the restore point can be put back, and no held badge for a normal one", () => {
    const h = html({ ...point, pinned: false, entries: [point.entries[2]] });
    expect(h).not.toContain("Review going back");
    expect(h).not.toContain("held by a rollout");
  });
  it("shows text from the node as text, never as markup", () => {
    const h = html({ ...point, entries: [{ name: "x", old_version: "1", saved: false, not_saved_reason: "<img src=x onerror=alert(1)>" }] });
    expect(h).not.toContain("<img");
    expect(h).toContain("&lt;img");
  });
  it("says who holds a restore point and offers to let go of it or delete it", () => {
    expect(heldByText("rollout:12")).toBe("held by rollout 12");
    expect(heldByText("someone else")).toBe("held by someone else");
    expect(heldByText(undefined)).toBe("held");
    const held = html({ ...point, pinned_by: "rollout:12" });
    expect(held).toContain("held by rollout 12");
    expect(held).toContain("Let go of it");
    expect(held).toContain("Delete this restore point");
    const free = html({ ...point, pinned: false, pinned_by: undefined });
    expect(free).not.toContain("Let go of it");
    expect(free).toContain("Delete this restore point");
  });
});
