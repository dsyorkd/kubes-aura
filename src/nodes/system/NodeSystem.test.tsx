import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ApiError } from "@/api/client";
import { AgentTooOld, JobStatus, PackageActions, PackagePlan, isAgentTooOld, Services, Storage, TimeAndDns, Updates } from "./NodeSystem";
import type { SystemInventory } from "./types";

const text = (el: React.ReactElement) => renderToString(el).split("<!-- -->").join("");

const arm: SystemInventory = {
  os_name: "Debian GNU/Linux 13 (trixie)", architecture: "arm64", package_manager: "apt", init_system: "systemd",
  block_devices: [{ name: "mmcblk0", path: "/dev/mmcblk0", type: "disk", size_bytes: 31914983424, children: [
    { name: "mmcblk0p1", path: "/dev/mmcblk0p1", type: "part", size_bytes: 536870912, fstype: "vfat", label: "bootfs", mountpoint: "/boot/firmware" },
  ] }],
  mounts: [
    { source: "/dev/mmcblk0p2", target: "/", fstype: "ext4", total_bytes: 1000, used_bytes: 950 },
    { source: "192.168.4.214:/pi", target: "/mnt/pi", fstype: "nfs4", network: true },
  ],
  services: [
    { name: "ssh.service", sub_state: "running", active_state: "active", enabled_state: "enabled", description: "OpenBSD Secure Shell server" },
    { name: "cups.service", sub_state: "dead", active_state: "inactive", enabled_state: "disabled" },
  ],
  updates: [{ name: "curl", current_version: "7", new_version: "8" }],
  time: { timezone: "America/Chicago", synchronized: true, ntp_enabled: true, service: "systemd-timesyncd", servers: ["192.168.4.1"] },
  dns: { servers: ["192.168.4.1"], search: ["lab.example"], resolver: "static" },
};

describe("NodeSystem sections", () => {
  it("lists disks with their partitions and flags a nearly full mount", () => {
    const out = text(<Storage inv={arm} />);
    expect(out).toContain("mmcblk0p1");
    expect(out).toContain("/boot/firmware");
    expect(out).toContain("bg-rose-400"); // 95% used
    expect(out).toContain("network");
  });

  it("shows only running services by default", () => {
    const out = text(<Services inv={arm} />);
    expect(out).toContain("ssh.service");
    expect(out).not.toContain("cups.service");
  });

  it("shows change buttons only when actions are offered", () => {
    expect(text(<Services inv={arm} />)).not.toContain("Restart");
    const withLogs = text(<Services inv={arm} onLogs={() => {}} />);
    expect(withLogs).toContain("Log");
    expect(withLogs).not.toContain("Restart");
    const admin = text(<Services inv={arm} onLogs={() => {}} onAction={() => {}} />);
    expect(admin).toContain("Restart");
    expect(admin).toContain("Stop"); // ssh is running
    expect(admin).toContain("Disable"); // and enabled
  });

  it("says so when the node has no systemd", () => {
    expect(text(<Services inv={{ package_manager: "apk" }} />)).toContain("does not use systemd");
  });

  it("lists updates, and explains a node with no package manager", () => {
    expect(text(<Updates inv={arm} />)).toContain("curl");
    expect(text(<Updates inv={{}} />)).toContain("No supported package manager");
  });

  it("shows time and DNS settings", () => {
    const out = text(<TimeAndDns inv={arm} />);
    expect(out).toContain("America/Chicago");
    expect(out).toContain("lab.example");
    expect(out).toContain("systemd-timesyncd");
  });
});

describe("NodeSystem with an old agent", () => {
  it("recognises the controller's 501 and explains it", () => {
    expect(isAgentTooOld(new ApiError(501, "x"))).toBe(true);
    expect(isAgentTooOld(new ApiError(502, "x"))).toBe(false);
    expect(isAgentTooOld(new Error("x"))).toBe(false);
    expect(text(<AgentTooOld />)).toContain("agent is too old");
  });
});

describe("PackageActions", () => {
  it("offers install, remove, refresh and upgrade, with install and remove off until a name is typed", () => {
    const out = text(<QueryClientProvider client={new QueryClient()}><PackageActions nodeId={1} inv={arm} /></QueryClientProvider>);
    for (const w of ["Install", "Remove", "Refresh lists", "Upgrade all", "package names"]) expect(out).toContain(w);
    expect(out).toMatch(/<button disabled=""[^>]*>Install/);
    expect(out).not.toMatch(/<button disabled=""[^>]*>Upgrade all/);
  });
});

describe("JobStatus", () => {
  it("shows only a succeeded job as green", () => {
    expect(text(<JobStatus state="succeeded" />)).toContain("emerald");
    for (const state of ["interrupted", "unknown", "something-new"]) {
      const out = text(<JobStatus state={state} />);
      expect(out, state).not.toContain("emerald");
      expect(out, state).toContain("amber");
    }
  });
  it("shows an interrupted job's explanation", () => {
    const out = text(<JobStatus state="interrupted" error="the package job was lost, probably because the agent restarted" />);
    expect(out).toContain("interrupted");
    expect(out).toContain("was lost");
    expect(text(<JobStatus state="something-new" />)).toContain("does not know");
    expect(text(<JobStatus state="failed" error="exited with code 100" />)).toContain("rose");
  });
});

describe("PackagePlan", () => {
  const noop = () => undefined;
  const base = { action: "remove" as const, packages: ["libfoo1"], onRun: noop, onCancel: noop };
  it("lists everything the change would remove, dependants included", () => {
    const out = text(<PackagePlan {...base} preview={{ simulated: true, output: ["Remv libfoo1"], removals: [{ name: "libfoo1", version: "1.2" }, { name: "htop" }] }} />);
    expect(out).toContain("remove 2 packages");
    expect(out).toContain("libfoo1 1.2");
    expect(out).toContain("htop");
    expect(out).toContain("Remove them");
    expect(out).not.toMatch(/<button disabled=""[^>]*>Remove them/);
  });
  it("refuses a change that would remove something the node needs", () => {
    const out = text(<PackagePlan {...base} preview={{ simulated: true, output: [], refused: "this change would also remove openssh-server, which is kept installed",
      removals: [{ name: "openssh-server", kept_reason: "it is needed to keep the node reachable" }] }} />);
    expect(out).toContain("kept installed");
    expect(out).toContain("text-rose-300");
    expect(out).toMatch(/<button disabled=""[^>]*>Remove them/);
  });
  it("says so when the package manager cannot show the change first", () => {
    const out = text(<PackagePlan {...base} action="install" packages={["htop"]} manager="pacman" preview={{ simulated: false, output: [], removals: [] }} />);
    expect(out).toContain("cannot show what this would do first");
    expect(out).toMatch(/Install/);
  });
});
