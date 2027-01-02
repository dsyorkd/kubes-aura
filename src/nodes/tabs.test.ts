import { describe, expect, it } from "vitest";
import { SECTIONS, SECTION_ROLE, TAB_KEYS, TAB_SECTIONS, isTab, pickSection, sectionsOf, tabPath, visibleTabs } from "./tabs";

describe("node page tabs", () => {
  it("holds every section in exactly one tab, so nothing on the old System view is lost", () => {
    const all = Object.values(TAB_SECTIONS).flat();
    expect(new Set(all).size).toBe(all.length);
    expect([...all].sort()).toEqual([...SECTIONS].sort());
    expect(SECTIONS).toHaveLength(24);
  });

  it("shows a viewer the Overview alone, an operator what the System view showed operators, an admin everything", () => {
    expect(visibleTabs("viewer")).toEqual(["overview"]);
    expect(visibleTabs("operator")).toEqual(["overview", "software", "storage", "network", "hardware"]);
    expect(visibleTabs("admin")).toEqual([...TAB_KEYS]);
    expect(sectionsOf("software", "operator")).toEqual(["Services", "Updates"]);
    expect(sectionsOf("security", "operator")).toEqual([]);
    expect(sectionsOf("hardware", "operator")).toEqual(["Sensors"]);
    // An operator sees exactly the five sections an operator saw before: Storage, Services, Updates, Time and DNS, Sensors.
    const operatorSees = Object.keys(TAB_SECTIONS).flatMap((t) => sectionsOf(t as keyof typeof TAB_SECTIONS, "operator"));
    expect(operatorSees.sort()).toEqual(["Sensors", "Services", "Storage", "Time and DNS", "Updates"]);
    expect(SECTIONS.filter((s) => SECTION_ROLE[s] === "admin")).toHaveLength(19);
  });

  it("picks the section asked for when it may be opened in that tab, else the tab's first", () => {
    expect(pickSection("storage", "Memory", "admin")).toBe("Memory");
    expect(pickSection("storage", "Memory", "operator")).toBe("Storage"); // an operator may not open Memory
    expect(pickSection("storage", "Services", "admin")).toBe("Storage"); // a section of another tab
    expect(pickSection("storage", null, "admin")).toBe("Storage");
    expect(pickSection("security", null, "operator")).toBeUndefined();
  });

  it("gives each tab and section its own address, with the Overview at the node's own", () => {
    expect(tabPath(5, "overview")).toBe("/nodes/5");
    expect(tabPath(5, "network")).toBe("/nodes/5/network");
    expect(tabPath(5, "network", "Time and DNS")).toBe("/nodes/5/network"); // the first section is the default
    expect(tabPath(5, "network", "Names")).toBe("/nodes/5/network?s=Names");
    expect(tabPath(5, "software", "Access control" as never)).toContain("?s=Access%20control");
    expect(isTab("storage")).toBe(true);
    expect(isTab("system")).toBe(false);
    expect(isTab(undefined)).toBe(false);
  });
});
