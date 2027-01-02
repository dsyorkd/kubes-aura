/**
 * How the node page is grouped. The tabs are by task (what you came to do), and each holds the sections that belong to it.
 * A tab has its own address (/nodes/5/storage) and a section its own query (?s=Memory), so a link or a reload opens the same view.
 */
export type Role = "viewer" | "operator" | "admin";
const RANK: Record<Role, number> = { viewer: 0, operator: 1, admin: 2 };

export const SECTIONS = [
  "Services", "Updates", "Processes", "Jobs", "Logs", "Files", "Modules", "Kernel", "Language",
  "Storage", "Memory",
  "Time and DNS", "Names", "Firewall",
  "SSH", "Security", "Access control", "Users", "Certificates",
  "Sensors", "Devices", "Boot", "Firmware", "Power",
] as const;
export type Section = (typeof SECTIONS)[number];

/** The lowest role that sees a section. Operators see what the System view always showed them; the rest is for admins. */
export const SECTION_ROLE: Record<Section, Role> = {
  Storage: "operator", Services: "operator", Updates: "operator", "Time and DNS": "operator", Sensors: "operator",
  Memory: "admin", Names: "admin", Language: "admin", Firewall: "admin", SSH: "admin", Security: "admin", "Access control": "admin", Users: "admin",
  Kernel: "admin", Modules: "admin", Devices: "admin", Processes: "admin", Certificates: "admin", Boot: "admin", Firmware: "admin",
  Jobs: "admin", Logs: "admin", Files: "admin", Power: "admin",
};

export const TAB_KEYS = ["overview", "software", "storage", "network", "security", "hardware"] as const;
export type TabKey = (typeof TAB_KEYS)[number];

export const TAB_LABEL: Record<TabKey, string> = {
  overview: "Overview", software: "Software", storage: "Storage", network: "Network", security: "Security", hardware: "Hardware",
};

/** The sections of each tab, in the order they are listed. Every section is in exactly one tab. */
export const TAB_SECTIONS: Record<Exclude<TabKey, "overview">, Section[]> = {
  software: ["Services", "Updates", "Processes", "Jobs", "Logs", "Files", "Modules", "Kernel", "Language"],
  storage: ["Storage", "Memory"],
  network: ["Time and DNS", "Names", "Firewall"],
  security: ["SSH", "Security", "Access control", "Users", "Certificates"],
  hardware: ["Sensors", "Devices", "Boot", "Firmware", "Power"],
};

export const isTab = (v: string | undefined): v is TabKey => !!v && (TAB_KEYS as readonly string[]).includes(v);

/** The sections of a tab that a person with this role may open. */
export function sectionsOf(tab: Exclude<TabKey, "overview">, role: Role): Section[] {
  return TAB_SECTIONS[tab].filter((s) => RANK[role] >= RANK[SECTION_ROLE[s]]);
}

/** The tabs a person sees: Overview for everyone, and a system tab only when it holds something they may open. Viewers get Overview alone. */
export function visibleTabs(role: Role): TabKey[] {
  return TAB_KEYS.filter((t) => t === "overview" || sectionsOf(t, role).length > 0);
}

/** The section to show: the one asked for if this person may open it in this tab, else the tab's first. */
export function pickSection(tab: Exclude<TabKey, "overview">, asked: string | null, role: Role): Section | undefined {
  const list = sectionsOf(tab, role);
  return list.find((s) => s === asked) ?? list[0];
}

/** The address of a tab, and of a section in it. The Overview is the node's own address. */
export function tabPath(nodeId: number, tab: TabKey, section?: Section): string {
  if (tab === "overview") return `/nodes/${nodeId}`;
  const base = `/nodes/${nodeId}/${tab}`;
  return section && section !== TAB_SECTIONS[tab][0] ? `${base}?s=${encodeURIComponent(section)}` : base;
}
