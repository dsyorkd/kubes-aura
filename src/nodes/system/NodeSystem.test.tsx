import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ApiError } from "@/api/client";
import type { FirewallFamily } from "@/api/hooks";
import { FirewallView, SharedDiskNotice, mountableDevices, mountRequest, unmountable, MountControls, FirewallControls, SSHView, SecurityView, AutoUpdatesControl, autoUpdatesRequest, updateScopeText, SSHControls, SSHKeys, addKeyRequest, removeKeyRequest, keyTextProblem, CloseOldSSHPort, closeOldPortRequest, sshRequest, sshLoginHow, firewallRequest, firewallScope, changeRequest, StuckChange, DiskHealthView, AgentTooOld, ChangeOutcome, PlanError, ChangePlan, JobStatus, PackageActions, PackagePlan, isAgentTooOld, Services, Storage, TimeAndDns, Updates, updateCounts, updateCountsText, restartText, bootFallbackText, PowerCard, PowerPlanView, PowerProgress, powerReady, powerRequest, powerInputFor, FormatPlanView, FormatCard, formatReady, formatRequest, formatInputFor, formattableDisks, diskLine  } from "./NodeSystem";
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

describe("system changes", () => {
  it("builds each kind of request and none until a value is typed", () => {
    expect(changeRequest("hostname", { text: "  ", search: "" }, false)).toBeNull();
    expect(changeRequest("hostname", { text: "pi-zero", search: "" }, false)).toEqual({ kind: "hostname", hostname: "pi-zero" });
    expect(changeRequest("timezone", { text: "Europe/Berlin", search: "" }, false)).toEqual({ kind: "timezone", timezone: "Europe/Berlin" });
    expect(changeRequest("ntp", { text: "192.168.4.1, pool.ntp.org", search: "" }, false)).toEqual({ kind: "ntp", ntp_servers: ["192.168.4.1", "pool.ntp.org"] });
    expect(changeRequest("dns", { text: "192.168.4.1 1.1.1.1", search: "lab.example" }, true))
      .toEqual({ kind: "dns", dns_servers: ["192.168.4.1", "1.1.1.1"], dns_search: ["lab.example"], allow_netboot: true });
  });
  it("shows what a change would do and tells people the node rolls it back by itself", () => {
    const out = text(<ChangePlan plan={{ summary: "Use these DNS servers: 10.0.0.2", before: "192.168.4.1", after: "10.0.0.2", steps: ["restart systemd-resolved"], warnings: ["Names are looked up through the new servers straight away."] }} onApply={() => undefined} />);
    for (const w of ["Use these DNS servers", "192.168.4.1", "restart systemd-resolved", "straight away", "puts the old one back by itself"]) expect(out).toContain(w);
    expect(out).not.toMatch(/<button disabled=""[^>]*>Apply/);
  });
  it("cannot apply a refused change", () => {
    const out = text(<ChangePlan plan={{ summary: "x", before: "", after: "", steps: [], warnings: [], refused: "this node boots from the network" }} onApply={() => undefined} />);
    expect(out).toContain("this node boots from the network");
    expect(out).toMatch(/<button disabled=""[^>]*>Apply/);
  });
  it("shows a confirmed change as kept, and anything else as a warning with the reason", () => {
    expect(text(<ChangeOutcome result={{ change_id: "1", kind: "dns", summary: "Use DNS 10.0.0.2", state: "confirmed" }} />)).toContain("so it was kept");
    const bad = text(<ChangeOutcome result={{ change_id: "1", kind: "dns", summary: "x", state: "pending_confirm", detail: "it will be rolled back" }} />);
    expect(bad).toContain("amber");
    expect(bad).not.toContain("emerald");
    expect(text(<ChangeOutcome error={new Error("the change was applied but could not be checked")} />)).toContain("could not be checked");
  });
});

describe("disk health", () => {
  it("shows each disk's verdict and why", () => {
    const out = text(<DiskHealthView data={{ smartctl_installed: true, disks: [
      { device: "/dev/sda", model: "Samsung SSD 860", verdict: "ok", temperature_c: 34, power_on_hours: 2400, percent_used: -1 },
      { device: "/dev/nvme0n1", verdict: "warning", percent_used: 93, notes: ["the drive has used 93% of its rated life"] },
    ] }} />);
    expect(out).toContain("/dev/sda");
    expect(out).toContain("34 °C");
    expect(out).toContain("100 days");
    expect(out).toContain("93% used");
    expect(out).toContain("rated life");
  });
  it("says why nothing was read", () => {
    const out = text(<DiskHealthView data={{ smartctl_installed: false, message: "smartctl (the smartmontools package) is not installed" }} />);
    expect(out).toContain("smartmontools");
    expect(out).not.toContain("No disks to check");
  });
  it("says how old the reading is", () => {
    expect(text(<DiskHealthView data={{ smartctl_installed: true, age_seconds: 400, disks: [{ device: "/dev/sda", verdict: "ok" }] }} />)).toContain("read 7 min ago");
    expect(text(<DiskHealthView data={{ smartctl_installed: true, age_seconds: 20, disks: [{ device: "/dev/sda", verdict: "ok" }] }} />)).toContain("read just now");
  });
});

describe("network device changes", () => {
  it("builds a request for DHCP and for a fixed address", () => {
    expect(changeRequest("network", { text: "eth1", search: "" }, false)).toEqual({ kind: "network", interface: "eth1", ipv4_method: "dhcp" });
    expect(changeRequest("network", { text: "eth1", search: "", method: "static", address: " 10.1.0.50/24 ", gateway: "10.1.0.1", allowPath: true }, false))
      .toEqual({ kind: "network", interface: "eth1", ipv4_method: "static", ipv4_address: "10.1.0.50/24", ipv4_gateway: "10.1.0.1", allow_path: true });
  });
  it("needs an interface, and an address when it is fixed", () => {
    expect(changeRequest("network", { text: " ", search: "" }, false)).toBeNull();
    expect(changeRequest("network", { text: "eth1", search: "", method: "static", address: "" }, false)).toBeNull();
  });
  it("drops the address fields when the method is DHCP", () => {
    expect(changeRequest("network", { text: "eth1", search: "", method: "dhcp", address: "10.1.0.50/24", gateway: "10.1.0.1" }, false))
      .toEqual({ kind: "network", interface: "eth1", ipv4_method: "dhcp" });
  });
});

describe("a change that did not end well", () => {
  it("shows a rollback that is still going and one that gave up", () => {
    const going = text(<StuckChange result={{ change_id: "1", kind: "dns", summary: "Use these DNS servers: 9.9.9.9", state: "reverting", detail: "rolling back is not finished, trying again in 15s" }} />);
    expect(going).toContain("reverting");
    expect(going).toContain("trying again");
    const failed = text(<StuckChange result={{ change_id: "2", kind: "network", summary: "Change eth1", state: "failed", detail: "The node may still be on the new setting" }} />);
    expect(failed).toContain("failed");
    expect(failed).toContain("still be on the new setting");
  });
  it("shows nothing for a change that ended well or no change", () => {
    expect(text(<StuckChange result={{ change_id: "3", kind: "dns", summary: "x", state: "confirmed" }} />)).toBe("");
    expect(text(<StuckChange />)).toBe("");
  });
});

describe("trying a rollback again", () => {
  const failed = { change_id: "1700000000-aabbccddeeff", kind: "network", summary: "Change eth1", state: "failed", detail: "The node may still be on the new setting" };
  it("offers the button only when the node says it can be tried again", () => {
    const yes = text(<StuckChange result={{ ...failed, can_retry_rollback: true }} onRetry={() => {}} />);
    expect(yes).toContain("Try the rollback again");
    expect(yes).toContain("Put right whatever stopped it first");
    expect(text(<StuckChange result={failed} onRetry={() => {}} />)).not.toContain("Try the rollback again");
    expect(text(<StuckChange result={{ ...failed, can_retry_rollback: true }} />)).not.toContain("Try the rollback again");
  });
  it("shows why a try was refused", () => {
    expect(text(<StuckChange result={{ ...failed, can_retry_rollback: true }} onRetry={() => {}} error={new Error("this change is confirmed")} />)).toContain("this change is confirmed");
  });
});

describe("mounting a disk", () => {
  const inv = { block_devices: [
    { name: "sda", path: "/dev/sda", type: "disk", children: [
      { name: "sda1", path: "/dev/sda1", type: "part", fstype: "ext4", size_bytes: 400_000_000_000 },
      { name: "sda2", path: "/dev/sda2", type: "part", fstype: "swap" },
      { name: "sda3", path: "/dev/sda3", type: "part", fstype: "crypto_LUKS" },
      { name: "sda4", path: "/dev/sda4", type: "part" },
      { name: "sda5", path: "/dev/sda5", type: "part", fstype: "ext4", mountpoint: "/mnt/old" }] },
    { name: "loop0", path: "/dev/loop0", type: "loop", fstype: "squashfs" },
  ], mounts: [{ source: "/dev/sda5", target: "/mnt/old", fstype: "ext4" }, { source: "/dev/root", target: "/", fstype: "ext4" }, { source: "x", target: "/var/lib/pi-agent", fstype: "ext4" }] } as unknown as SystemInventory;
  it("offers only unmounted disks that hold a filesystem", () => {
    expect(mountableDevices(inv).map((d) => d.path)).toEqual(["/dev/sda1"]);
  });
  it("offers only mounts under /mnt and /media to take off", () => {
    expect(unmountable(inv)).toEqual(["/mnt/old"]);
  });
  it("builds a request, and needs a disk and a mount point to mount", () => {
    expect(mountRequest({ action: "mount", device: "/dev/sda1", mountpoint: " /mnt/data ", persist: true, readOnly: false }))
      .toEqual({ kind: "mount", storage_action: "mount", device: "/dev/sda1", mountpoint: "/mnt/data", persist: true, read_only: undefined });
    expect(mountRequest({ action: "mount", device: "", mountpoint: "/mnt/data", persist: false, readOnly: false })).toBeNull();
    expect(mountRequest({ action: "mount", device: "/dev/sda1", mountpoint: " ", persist: false, readOnly: false })).toBeNull();
    expect(mountRequest({ action: "unmount", device: "", mountpoint: "/mnt/old", persist: false, readOnly: true }))
      .toEqual({ kind: "mount", storage_action: "unmount", mountpoint: "/mnt/old", persist: undefined });
  });
  it("renders the form with the disk list", () => {
    const out = text(<QueryClientProvider client={new QueryClient()}><MountControls nodeId={1} inv={inv} /></QueryClientProvider>);
    expect(out).toContain("Mount a disk");
    expect(out).toContain("/dev/sda1");
    expect(out).toContain("Keep it mounted after restarts");
  });
});

describe("a disk another machine may use", () => {
  it("says nothing for a local disk", () => {
    expect(text(<SharedDiskNotice readOnly={false} allow={false} onAllow={() => {}} onReadOnly={() => {}} />)).toBe("");
  });
  it("offers read only first and a separate confirmation for writing", () => {
    const out = text(<SharedDiskNotice kind="iSCSI disk" readOnly={false} allow={false} onAllow={() => {}} onReadOnly={() => {}} />);
    expect(out).toContain("iSCSI disk");
    expect(out).toContain("Mount it read only instead");
    expect(out).toContain("no other machine writes to this disk");
  });
  it("shows only that it is read only once chosen", () => {
    const out = text(<SharedDiskNotice kind="iSCSI disk" readOnly allow={false} onAllow={() => {}} onReadOnly={() => {}} />);
    expect(out).toContain("mounted read only");
    expect(out).not.toContain("no other machine writes");
  });
  it("sends the confirmation only when it is given", () => {
    const base = { action: "mount" as const, device: "/dev/sda1", mountpoint: "/mnt/data", persist: false, readOnly: false };
    expect(mountRequest(base)?.allow_shared).toBeUndefined();
    expect(mountRequest({ ...base, allowShared: true })?.allow_shared).toBe(true);
  });
});

describe("firewall view", () => {
  const both: FirewallFamily[] = [
    { family: "ipv4", state: "protected", default_incoming: "deny", layers: ["ufw: active, incoming denied by default"] },
    { family: "ipv6", state: "protected", default_incoming: "deny" },
  ];
  it("is green only when both families deny by default, and says what is filtering", () => {
    const out = text(<FirewallView data={{
      backend: "ufw", active: true, verdict: "protected", installed: ["ufw", "iptables"], default_incoming: "deny", default_outgoing: "allow",
      families: both,
      rules: [{ text: "22/tcp", action: "allow", port: "22", protocol: "tcp", direction: "in", family: "ipv4" }, { text: "x", action: "deny", port: "5353", protocol: "udp", source: "10.0.0.0/8", family: "both" }],
      listening: [{ protocol: "tcp", address: "0.0.0.0", port: 22, process: "sshd" }],
    }} />);
    expect(out).toContain("Protected (ufw)");
    expect(out).toContain("Incoming traffic is blocked");
    expect(out).toContain("IPv4 and IPv6");
    expect(out).toContain("sshd");
    expect(out).toContain("Found on the node: ufw, iptables");
  });
  it("does not call a node protected when one family is open", () => {
    const out = text(<FirewallView data={{
      backend: "iptables", active: true, verdict: "partly",
      families: [both[0], { family: "ipv6", state: "open", detail: "the IPv6 INPUT chain accepts by default" }],
      warnings: ["IPv6 is open: the IPv6 INPUT chain accepts by default."],
    }} />);
    expect(out).toContain("Only partly protected");
    expect(out).not.toContain("Protected (");
    expect(out).toContain("IPv6");
    expect(out).toContain("open");
  });
  it("says it could not tell rather than showing green", () => {
    const out = text(<FirewallView data={{ backend: "iptables", active: false, verdict: "unknown", families: [{ family: "ipv4", state: "unknown", detail: "iptables could not be read" }, both[1]] }} />);
    expect(out).toContain("Could not tell");
    expect(out).toContain("could not tell");
  });
  it("lists what Docker and Kubernetes publish past the rules", () => {
    const out = text(<FirewallView data={{
      backend: "ufw", active: true, verdict: "protected", families: both, hidden_rules: 12,
      exposed: [{ protocol: "tcp", port: "8080", target: "172.17.0.2:80", via: "docker", family: "ipv4" }, { protocol: "tcp", port: "30080", target: "the Kubernetes service default/web:http", via: "kubernetes", bind: "127.0.0.1/32" }],
    }} />);
    expect(out).toContain("Published past the firewall");
    expect(out).toContain("172.17.0.2:80");
    expect(out).toContain("default/web:http");
    expect(out).toContain("12 more rules in other chains");
  });
  it("says plainly when nothing is filtering", () => {
    const out = text(<FirewallView data={{ backend: "none", active: false, verdict: "open", warnings: ["No firewall tool is installed so every port is reachable"], listening: [] }} />);
    expect(out).toContain("No firewall");
    expect(out).toContain("every port is reachable");
    expect(out).toContain("Nothing to list");
  });
});

describe("firewall changes", () => {
  const base = { action: "allow" as const, port: "8080", protocol: "tcp" as const, source: "", backend: "ufw", allowNetboot: false };
  it("builds a request from a port, protocol and optional source", () => {
    expect(firewallRequest(base)).toEqual({ kind: "firewall", firewall_action: "allow", firewall_backend: "ufw", allow_netboot: undefined, firewall_port: "8080", firewall_protocol: "tcp", firewall_source: undefined });
    expect(firewallRequest({ ...base, port: " 8000-8100 ", source: " 192.168.1.0/24 ", protocol: "udp" })).toMatchObject({ firewall_port: "8000:8100", firewall_source: "192.168.1.0/24", firewall_protocol: "udp" });
  });
  it("is not complete without a valid port, but turning it on or off needs none", () => {
    expect(firewallRequest({ ...base, port: "" })).toBeNull();
    expect(firewallRequest({ ...base, port: "http" })).toBeNull();
    expect(firewallRequest({ ...base, port: "80; reboot" })).toBeNull();
    expect(firewallRequest({ ...base, action: "enable", port: "" })?.firewall_action).toBe("enable");
    expect(firewallRequest({ ...base, action: "disable", port: "" })?.firewall_port).toBeUndefined();
  });
  it("carries the netboot acknowledgement and the tool the person saw", () => {
    const r = firewallRequest({ ...base, allowNetboot: true, backend: "firewalld" });
    expect(r?.allow_netboot).toBe(true);
    expect(r?.firewall_backend).toBe("firewalld");
  });
  it("renders the form, names the tool, and asks for the netboot acknowledgement only for a netboot node", () => {
    const fw = { backend: "ufw", active: true };
    const plain = text(<QueryClientProvider client={new QueryClient()}><FirewallControls nodeId={1} data={fw} inv={arm} /></QueryClientProvider>);
    expect(plain).toContain("Change the firewall");
    expect(plain).toContain("Uses ufw. It is never changed to another tool.");
    expect(plain).toContain("Turn off");
    expect(plain).not.toContain("Turn on");
    expect(plain).not.toContain("boots from the network");
    const net = text(<QueryClientProvider client={new QueryClient()}><FirewallControls nodeId={1} data={fw} inv={{ ...arm, netboot: true, netboot_reason: "root over iSCSI" }} /></QueryClientProvider>);
    expect(net).toContain("root over iSCSI");
  });
  it("offers Turn on, as ufw, when ufw is installed but off", () => {
    const off = { backend: "none", active: false, installed: ["ufw", "iptables"] };
    expect(firewallScope(off)).toMatchObject({ tool: "ufw", verbs: ["enable"] });
    expect(firewallRequest({ ...base, action: "enable", backend: firewallScope(off).tool! })?.firewall_backend).toBe("ufw");
    const out = text(<QueryClientProvider client={new QueryClient()}><FirewallControls nodeId={1} data={off} inv={arm} /></QueryClientProvider>);
    expect(out).toContain("Turn on");
    expect(out).toContain("ufw is installed and off");
    expect(out).not.toContain("Allow");
    expect(out).not.toContain("Only from");
  });
  it("says plainly when the page cannot change the firewall", () => {
    for (const data of [{ backend: "none", active: false, installed: ["iptables"] }, { backend: "iptables", active: true, installed: ["iptables"] }, { backend: "none", active: false }]) {
      expect(firewallScope(data).tool).toBeUndefined();
      const out = text(<QueryClientProvider client={new QueryClient()}><FirewallControls nodeId={1} data={data} inv={arm} /></QueryClientProvider>);
      expect(out).toContain("can change ufw, firewalld and nftables");
      expect(out).not.toContain("Review");
    }
  });
  it("turns on and off only for ufw, and rules need a running firewall", () => {
    expect(firewallScope({ backend: "ufw", active: false }).verbs).toEqual(["allow", "deny", "remove", "enable"]);
    expect(firewallScope({ backend: "ufw", active: true }).verbs).toEqual(["allow", "deny", "remove", "disable"]);
    for (const backend of ["firewalld", "nftables"]) expect(firewallScope({ backend, active: true }).verbs).toEqual(["allow", "deny", "remove"]);
  });
  it("lists what stays open in the plan", () => {
    const out = text(<ChangePlan plan={{ summary: "Block 8081/tcp", before: "", after: "", steps: [], warnings: [], kept_open: ["22/tcp (SSH)", "9091/tcp (this agent)"] }} onApply={() => undefined} />);
    expect(out).toContain("Stays open whatever the rule says");
    expect(out).toContain("9091/tcp (this agent)");
  });
});

describe("the SSH view", () => {
  const data = {
    installed: true, service: "ssh.service", service_state: "active", ports: [22], sessions: 1, settings_known: true, config_valid: true, dropins_read: true,
    settings: [{ name: "passwordauthentication", value: "no", source: "/etc/ssh/sshd_config.d/10-pi.conf:1", note: "/etc/ssh/sshd_config:5 also sets it to \"yes\", but the first value wins" }],
    users: [
      { name: "alice", can_login: true, sudo: true, allowed: true, answered: true, password_auth: "no", pubkey_auth: "yes", keys: [{ type: "ssh-ed25519", fingerprint: "SHA256:abc", comment: "alice@laptop", restrictions: "from=10.0.0.0/8", file: "/home/alice/.ssh/authorized_keys", line: 1 }] },
      { name: "bob", can_login: true, allowed: false, answered: true, password_auth: "no", pubkey_auth: "yes" },
    ],
    host_keys: [{ type: "ssh-ed25519", fingerprint: "SHA256:hostkey" }],
    warnings: ["root may log in with a password"],
  };
  it("shows the running server, what sshd uses and where it comes from", () => {
    const out = text(<SSHView data={data} />);
    expect(out).toContain("ssh.service active");
    expect(out).toContain("Listening on port 22");
    expect(out).toContain("1 open session");
    expect(out).toContain("/etc/ssh/sshd_config.d/10-pi.conf:1");
    expect(out).toContain("the first value wins");
    expect(out).toContain("root may log in with a password");
  });
  it("lists keys by fingerprint with their restrictions, and who is let in", () => {
    const out = text(<SSHView data={data} />);
    expect(out).toContain("SHA256:abc");
    expect(out).toContain("alice@laptop");
    expect(out).toContain("from=10.0.0.0/8");
    expect(out).toContain("can use sudo");
    expect(out).toContain("SHA256:hostkey");
    expect(sshLoginHow(data.users[0])).toBe("1 key");
    expect(sshLoginHow(data.users[1])).toContain("allow and deny lists");
    expect(sshLoginHow({ name: "x", can_login: true, allowed: true, answered: true, password_auth: "no", pubkey_auth: "yes" })).toContain("cannot log in");
    expect(sshLoginHow({ name: "x", can_login: true, allowed: true, answered: true, password_auth: "yes", keys: [{ type: "a", fingerprint: "b" }, { type: "a", fingerprint: "c" }] })).toBe("2 keys and password");
    expect(sshLoginHow({ name: "r", can_login: true, allowed: false, answered: true, root_login: "no" })).toBe("root login is off");
  });
  it("says could not tell when sshd did not answer, never that the person cannot log in", () => {
    expect(sshLoginHow({ name: "x", can_login: true, allowed: true, password_auth: "" })).toContain("could not tell");
    const out = text(<SSHView data={{ installed: true, settings_known: false, users: [{ name: "x", can_login: true }] }} />);
    expect(out).toContain("could not tell");
    expect(out).not.toContain("cannot log in");
  });
  it("does not say cannot log in when keys or certificates may come from elsewhere", () => {
    const u = { name: "x", can_login: true, allowed: true, answered: true, password_auth: "no", pubkey_auth: "yes" };
    expect(sshLoginHow(u, true)).toBe("no key listed here");
    const out = text(<SSHView data={{ installed: true, settings_known: true, other_login_sources: ["authorizedkeyscommand /usr/local/bin/keys %u"], users: [u] }} />);
    expect(out).toContain("may also come from authorizedkeyscommand");
    expect(out).toContain("no key listed here");
    expect(out).not.toContain("cannot log in");
  });
  it("says what the settings were evaluated for when there are Match blocks, and when addresses differ", () => {
    const out = text(<SSHView data={{ installed: true, settings_known: true, match_blocks: true, users: [{ name: "x", can_login: true, allowed: true, answered: true, address_dependent: true, password_auth: "no", keys: [{ type: "a", fingerprint: "SHA256:z" }] }] }} />);
    expect(out).toContain("for a connection from the node itself");
    expect(out).toContain("differs by address");
  });
  it("says so when sshd is not installed, did not answer, or does not accept its configuration", () => {
    expect(text(<SSHView data={{ installed: false }} />)).toContain("No SSH server is installed");
    expect(text(<SSHView data={{ installed: true, settings: [] }} />)).toContain("sshd would not say what it does");
    expect(text(<SSHView data={{ installed: true, config_valid: false, config_error: "Bad configuration option" }} />)).toContain("does not accept its configuration");
  });
});

describe("changing SSH settings", () => {
  it("builds a request only from what was chosen and a port that is a number from 1 to 65535", () => {
    expect(sshRequest({ password: "", root: "", port: "" })).toBeNull();
    expect(sshRequest({ password: "", root: "", port: "0" })).toBeNull();
    expect(sshRequest({ password: "", root: "", port: "65536" })).toBeNull();
    expect(sshRequest({ password: "", root: "", port: "22; rm" })).toBeNull();
    expect(sshRequest({ password: "no", root: "", port: "" })).toEqual({ kind: "ssh", ssh_action: "set", ssh_password_auth: "no" });
    expect(sshRequest({ password: "no", root: "no", port: " 2222 " })).toEqual({ kind: "ssh", ssh_action: "set", ssh_password_auth: "no", ssh_root_login: "no", ssh_port: "2222" });
  });
  it("shows what the node does now and says sessions stay connected", () => {
    const out = text(<QueryClientProvider client={new QueryClient()}><SSHControls nodeId={1} data={{ installed: true, ports: [22], settings: [{ name: "passwordauthentication", value: "yes" }, { name: "permitrootlogin", value: "without-password" }] }} /></QueryClientProvider>);
    expect(out).toContain("Change SSH settings");
    expect(out).toContain("(now yes)");
    expect(out).toContain("Open sessions stay connected");
    expect(out).toContain("opened in the node&#x27;s firewall first");
    expect(out).toContain("stays open until you close it");
  });
});

describe("closing the old SSH port", () => {
  it("is its own request, for one chosen port", () => {
    expect(closeOldPortRequest(null)).toBeNull();
    expect(closeOldPortRequest(0)).toBeNull();
    expect(closeOldPortRequest(2222)).toEqual({ kind: "ssh", ssh_action: "close_old_ports", ssh_port: "2222" });
  });
  it("lists the ports sshd listens on and says sessions stay connected", () => {
    const out = text(<QueryClientProvider client={new QueryClient()}><CloseOldSSHPort nodeId={1} ports={[22, 2222]} /></QueryClientProvider>);
    expect(out).toContain("Close the old SSH port");
    expect(out).toContain("port 22 and 2222");
    expect(out).toContain("Keep 2222");
    expect(out).toContain("Open sessions stay connected");
    expect(out).toContain("refuses while its firewall");
  });
  it("shows the reason when the node refuses", () => {
    const out = text(<ChangePlan plan={{ summary: "Close the old SSH port", before: "", after: "", steps: [], warnings: [], refused: "every open SSH session is on a port that would be closed" }} onApply={() => undefined} />);
    expect(out).toContain("every open SSH session is on a port that would be closed");
    expect(out).toContain("disabled");
  });
});

describe("the security view", () => {
  it("shows protection, accounts, sudo rules and failed logins, and flags what needs attention", () => {
    const out = text(<SecurityView data={{
      warnings: ["the account open has an empty password"],
      auto_updates: { tool: "unattended-upgrades", installed: true, enabled: true, known: true, detail: "runs from the timer" },
      fail2ban: { installed: false, known: true },
      mac: { system: "apparmor", mode: "enabled", profiles_enforce: 20, profiles_complain: 1, known: true },
      logins: { known: true, total: 3, window: "24 hours", top: [{ user: "admin", source: "203.0.113.9", count: 3 }] },
      accounts_known: true,
      accounts: [{ name: "open", uid: 1001, state: "empty_password" }, { name: "backup", uid: 1002, state: "ok", limited_sudo: true, note: "limited sudo, which may still allow full root access" }, { name: "pi", uid: 1000, state: "ok", sudo: true, never_expires: true }],
      sudo_known: false, sudo_detail: "/etc/sudoers defines aliases",
      sudo_rules: [{ who: "pi", run_as: "ALL", all_commands: true, nopasswd: true, file: "/etc/sudoers.d/90-pi", line: 1 }],
    }} />);
    expect(out).toContain("Needs attention");
    expect(out).toContain("empty password");
    expect(out).toContain("unattended-upgrades on");
    expect(out).toContain("fail2ban is not installed");
    expect(out).toContain("20 profiles enforcing");
    expect(out).toContain("203.0.113.9");
    expect(out).toContain("limited, may still reach root");
    expect(out).toContain("full root");
    expect(out).toContain("never expires");
    expect(out).toContain("This list is incomplete: /etc/sudoers defines aliases");
    expect(out).toContain("not asked");
  });
  it("says could not tell instead of showing a clean bill of health", () => {
    const out = text(<SecurityView data={{ auto_updates: { tool: "none", known: false }, logins: { known: false, detail: "no journal or auth log could be read" }, accounts_known: false, sudo_known: false }} />);
    expect(out).toContain("could not tell");
    expect(out).toContain("no journal or auth log could be read");
    expect(out).toContain("state of passwords is unknown");
    expect(out).toContain("This list is incomplete");
  });
});

describe("SSH keys", () => {
  const pub = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl me@laptop";
  const fp = "SHA256:" + "a".repeat(43);
  it("sends one public key line and nothing else", () => {
    expect(addKeyRequest("alice", pub)).toEqual({ kind: "ssh", ssh_action: "add_key", ssh_user: "alice", ssh_key: pub });
    expect(addKeyRequest("", pub)).toBeNull();
    expect(addKeyRequest("alice", "")).toBeNull();
    expect(addKeyRequest("alice", pub + "\n" + pub)).toBeNull();
    expect(addKeyRequest("alice", "not a key")).toBeNull();
    expect(addKeyRequest("alice", "-----BEGIN OPENSSH " + "PRIVATE KEY-----")).toBeNull();
  });
  it("removes by fingerprint only", () => {
    expect(removeKeyRequest("alice", fp)).toEqual({ kind: "ssh", ssh_action: "remove_key", ssh_user: "alice", ssh_fingerprint: fp });
    expect(removeKeyRequest("alice", "SHA256:short")).toBeNull();
    expect(removeKeyRequest("", fp)).toBeNull();
  });
  it("says what is wrong with pasted text without repeating it", () => {
    const priv = "-----BEGIN OPENSSH " + "PRIVATE KEY-----\nsecretsecret";
    expect(keyTextProblem(priv)).toContain("private key");
    expect(keyTextProblem(priv)).not.toContain("secretsecret");
    expect(keyTextProblem("hello")).toContain("not a public key");
    expect(keyTextProblem(pub)).toBe("");
    expect(keyTextProblem("")).toBe("");
  });
  it("lists the keys of each account by fingerprint with a remove button", () => {
    const out = text(<QueryClientProvider client={new QueryClient()}><SSHKeys nodeId={1} users={[
      { name: "alice", can_login: true, keys: [{ type: "ssh-ed25519", fingerprint: fp, comment: "me@laptop" }] },
      { name: "bob", can_login: true },
      { name: "www", can_login: false },
    ]} /></QueryClientProvider>);
    expect(out).toContain("SSH keys");
    expect(out).toContain(fp);
    expect(out).toContain("Remove key " + fp + " from alice");
    expect(out).toContain("no keys");
    expect(out).not.toContain("www");
    expect(out).toContain("never the private one");
  });
});

describe("an agent that does not know a change", () => {
  it("is told in words, for the plan and for the outcome", () => {
    const old = new ApiError(501, "not implemented");
    expect(text(<PlanError error={old} />)).toContain("agent is too old for this change");
    expect(text(<ChangeOutcome error={old} />)).toContain("agent is too old for this change");
    expect(text(<ChangeOutcome error={new Error("boom")} />)).toContain("boom");
  });
});

describe("automatic security updates control", () => {
  it("sends yes or no for the one action", () => {
    expect(autoUpdatesRequest(true)).toEqual({ kind: "security", security_action: "auto_updates", security_enabled: "yes" });
    expect(autoUpdatesRequest(false)).toEqual({ kind: "security", security_action: "auto_updates", security_enabled: "no" });
  });
  it("shows the state and the buttons, or says what to install first", () => {
    const wrap = (el: React.ReactElement) => text(<QueryClientProvider client={new QueryClient()}>{el}</QueryClientProvider>);
    const on = wrap(<AutoUpdatesControl nodeId={1} data={{ tool: "unattended-upgrades", installed: true, enabled: true, known: true }} />);
    expect(on).toContain("Now <strong>on</strong>");
    expect(on).toContain("Turn off");
    const none = wrap(<AutoUpdatesControl nodeId={1} data={{ tool: "none", installed: false, known: true }} />);
    expect(none).toContain("Install unattended-upgrades or dnf-automatic from the Updates section first");
    expect(none).not.toContain("Turn on");
    const unknown = wrap(<AutoUpdatesControl nodeId={1} data={{ tool: "dnf-automatic", installed: true, known: false }} />);
    expect(unknown).toContain("could not say");
    expect(unknown).not.toContain("Turn on");
  });
});

describe("what automatic updates will install", () => {
  it("says dnf-automatic installs everything unless upgrade_type is security", () => {
    const dnf = { tool: "dnf-automatic", installed: true, known: true, enabled: false, installs: "all" as const, detail: "upgrade_type = default" };
    expect(updateScopeText(dnf)).toContain("every available update, not only security ones");
    expect(updateScopeText(dnf)).toContain("upgrade_type = security");
    const html = renderToString(<QueryClientProvider client={new QueryClient()}><AutoUpdatesControl nodeId={1} data={dnf} /></QueryClientProvider>);
    expect(html).toContain("not only security ones");
    expect(html.indexOf("not only security ones")).toBeLessThan(html.indexOf("Turn on"));
    expect(updateScopeText({ ...dnf, installs: "security" })).toBe("A run installs security updates only.");
  });
  it("lists apt's allowed origins and admits when the node could not tell", () => {
    const apt = { tool: "unattended-upgrades", installed: true, known: true, enabled: true, installs: "listed" as const, origins: ["${distro_id}:${distro_codename}-security", "${distro_id}ESM:${distro_codename}"] };
    expect(updateScopeText(apt)).toContain("-security, ${distro_id}ESM");
    expect(updateScopeText(apt)).toContain("not always security only");
    expect(updateScopeText({ tool: "dnf-automatic", installed: true })).toContain("could not say which updates");
    expect(updateScopeText({ tool: "none", installed: false })).toBe("");
  });
});

describe("Power", () => {
  const plan = { action: "reboot" as const, hostname: "pi-04", warnings: ["This is the only server of cluster lab."], comes_back: "yes" as const, comes_back_detail: "", needs_hostname: false, digest: "abc:def" };
  it("lists what the node runs and holds the button until it is acknowledged", () => {
    const t = text(<PowerPlanView plan={plan} onApply={() => {}} />);
    expect(t).toContain("only server of cluster lab");
    expect(t).toContain("I know this will interrupt");
    expect(powerReady(plan, false, "")).toBe(false);
    expect(powerReady(plan, true, "")).toBe(true);
  });
  it("needs the exact node name for a shutdown and says it may not come back", () => {
    const sd = { ...plan, action: "shutdown" as const, comes_back: "no" as const, comes_back_detail: "A Raspberry Pi has to be switched on by hand.", needs_hostname: true, warnings: [] };
    const t = text(<PowerPlanView plan={sd} onApply={() => {}} />);
    expect(t).toContain("Type the node");
    expect(t).toContain("switched on by hand");
    expect(powerReady(sd, false, "PI-04")).toBe(false);
    expect(powerReady(sd, false, "pi-04")).toBe(true);
    expect(powerReady({ ...sd, hostname: "" }, false, "")).toBe(false);
  });
  it("sends the digest of the plan that was read with the acknowledgement and the typed name", () => {
    expect(powerRequest(plan, true, "")).toEqual({ action: "reboot", acknowledge: true, plan_digest: "abc:def" });
    expect(powerRequest({ ...plan, action: "shutdown", needs_hostname: true }, true, "pi-04")).toEqual({ action: "shutdown", acknowledge: true, plan_digest: "abc:def", confirm_hostname: "pi-04" });
  });
  it("forgets the tick and the typed name when the plan changes", () => {
    const read = { digest: "abc:def", ack: true, typed: "pi-04" };
    expect(powerInputFor(read, plan)).toEqual(read);
    const changed = { ...plan, digest: "abc:other", warnings: [...plan.warnings, "A K3s server runs here."] };
    expect(powerInputFor(read, changed)).toEqual({ digest: "abc:other", ack: false, typed: "" });
    expect(powerInputFor(null, plan)).toEqual({ digest: "abc:def", ack: false, typed: "" });
    expect(powerReady(changed, powerInputFor(read, changed).ack, powerInputFor(read, changed).typed)).toBe(false);
  });
  it("shows a refusal with no button to press and the outcome in words", () => {
    expect(powerReady({ ...plan, refused: "A change is waiting." }, true, "")).toBe(false);
    expect(text(<PowerPlanView plan={{ ...plan, refused: "A change is waiting." }} onApply={() => {}} />)).toContain("A change is waiting.");
    expect(text(<PowerProgress state={{ action: "reboot", state: "not_back", started_at: "2026-12-24T19:00:00Z", seconds: 600 }} />)).toContain("did not come back");
  });
});

describe("Format a disk", () => {
  const plan = { device: "/dev/sdb", name: "sdb", type: "disk", size_bytes: 1000204886016, model: "WD Blue", serial: "WD-1234", removable: false,
    contents: ['sdb1, ext4 "photos", 500.0 GB', 'sdb2, ntfs "backup"'], refusals: [] as string[], fstype: "ext4", label: "data", available_fstypes: ["ext4", "xfs"], digest: "abc" };
  it("shows the model, serial number and everything that would be erased", () => {
    const t = text(<FormatPlanView plan={plan} onApply={() => {}} />);
    expect(t).toContain("WD Blue");
    expect(t).toContain("WD-1234");
    expect(t).toContain("photos");
    expect(t).toContain("backup");
    expect(t).toContain("cannot be undone");
    expect(t).toContain("Type the disk");
  });
  it("needs the exact name and offers nothing when the node refuses the disk", () => {
    expect(formatReady(plan, "")).toBe(false);
    expect(formatReady(plan, "SDB")).toBe(false);
    expect(formatReady(plan, "/dev/sdb")).toBe(false);
    expect(formatReady(plan, "sdb")).toBe(true);
    const refused = { ...plan, refusals: ["sdb1 holds system or boot files (it is mounted at /boot/firmware)"] };
    expect(formatReady(refused, "sdb")).toBe(false);
    const t = text(<FormatPlanView plan={refused} onApply={() => {}} />);
    expect(t).toContain("not formatted from here");
    expect(t).toContain("boot files");
    expect(t).not.toContain("Erase and format");
    expect(t).not.toContain("Type the disk");
  });
  it("sends the name, the serial number shown and the plan's digest", () => {
    expect(formatRequest(plan, "sdb")).toEqual({ device: "/dev/sdb", fstype: "ext4", label: "data", confirm_name: "sdb", serial: "WD-1234", wwn: "", plan_digest: "abc" });
    expect(formatRequest({ ...plan, wwn: "0x5000c500aaaa" }, "sdb")).toMatchObject({ wwn: "0x5000c500aaaa" });
    expect(formatRequest({ ...plan, serial: "", label: "" }, "sdb")).toMatchObject({ serial: "", label: undefined });
  });
  it("shows the ids a person can compare with the disk they mean to erase", () => {
    const t = text(<FormatPlanView plan={{ ...plan, ids: ["partition table id aaaa", "sdb1 filesystem id uuid-1"] }} onApply={() => {}} />);
    expect(t).toContain("Ids to compare");
    expect(t).toContain("partition table id aaaa");
    expect(text(<FormatPlanView plan={plan} onApply={() => {}} />)).not.toContain("Ids to compare");
  });
  it("forgets the typed name when the plan changes", () => {
    const saved = { digest: "abc", typed: "sdb" };
    expect(formatInputFor(saved, plan)).toEqual(saved);
    expect(formatInputFor(saved, { ...plan, digest: "other" })).toEqual({ digest: "other", typed: "" });
  });
  it("offers whole disks only and says so when a disk reports no serial number", () => {
    const disks = formattableDisks({ block_devices: [
      { name: "sda", path: "/dev/sda", type: "disk", children: [{ name: "sda1", path: "/dev/sda1", type: "part" }] },
      { name: "sdb", path: "/dev/sdb", type: "disk", model: "WD Blue", size_bytes: 1000204886016 },
      { name: "loop0", path: "/dev/loop0", type: "loop" },
    ] } as SystemInventory);
    expect(disks.map((d) => d.name)).toEqual(["sda", "sdb"]);
    expect(diskLine(disks[1])).toContain("WD Blue");
    const t = text(<FormatPlanView plan={{ ...plan, serial: "", identity_note: "this disk reports no serial number, so it is recognised by its model, size and contents only" }} onApply={() => {}} />);
    expect(t).toContain("none reported");
    expect(t).toContain("no serial number");
    expect(text(<QueryClientProvider client={new QueryClient()}><FormatCard nodeId={1} inv={{ block_devices: [] } as SystemInventory} /></QueryClientProvider>)).toContain("No whole disks found");
  });
});

describe("kinds of update and the restart notice", () => {
  const ups = [
    { name: "openssl", security: "security" }, { name: "vim", security: "other" }, { name: "docker-ce", security: "unknown" }, { name: "old" },
  ];
  it("counts an update the node cannot classify as unknown, never as ordinary", () => {
    expect(updateCounts(ups)).toEqual({ security: 1, other: 1, unknown: 2 });
    expect(updateCountsText(ups)).toBe("1 security, 1 other, 2 the node cannot tell");
    expect(updateCountsText([{ name: "a", security: "other" }])).toBe("0 security, 1 other");
    expect(updateCountsText([])).toBe("");
  });
  it("says whether a restart is needed, not needed or unknown, and why", () => {
    expect(restartText({ state: "yes", reasons: ["kernel", "glibc"] })).toEqual({ tone: "warn", text: "This node needs a restart: kernel, glibc." });
    expect(restartText({ state: "no" })).toEqual({ tone: "ok", text: "This node does not need a restart." });
    expect(restartText({ state: "unknown", unknown_reason: "update-notifier-common is not installed" }).text).toContain("cannot be told: update-notifier-common is not installed");
    expect(restartText({ state: "unknown" }).text).toBe("Whether this node needs a restart cannot be told.");
    expect(restartText(undefined).tone).toBe("muted");
  });
  it("shows each update's kind and the restart line in the Updates card", () => {
    const html = text(<Updates inv={{ package_manager: "apt", updates: ups, restart: { state: "yes", reasons: ["libc6"] } }} />);
    expect(html).toContain("This node needs a restart: libc6.");
    expect(html).toContain("1 security, 1 other, 2 the node cannot tell");
    expect(html).toContain("cannot tell");
    expect(html).toContain(">security<");
  });
});

describe("another way to start, shown at the power buttons", () => {
  it("is warning amber for no and muted, never green, for unknown or a missing answer", () => {
    expect(bootFallbackText({ state: "no", reason: "the boot order is sd and no other disk was found" })).toEqual({
      tone: "warn", text: "This node has no other way to start. If the normal start fails it will not come back on its own (the boot order is sd and no other disk was found)." });
    expect(bootFallbackText({ state: "unknown", reason: "vcgencmd is not installed" }).tone).toBe("muted");
    expect(bootFallbackText({ state: "unknown" }).text).toContain("Treat it as unable to come back");
    expect(bootFallbackText(undefined).tone).toBe("muted");
    expect(bootFallbackText({ state: "something new" }).tone).toBe("muted");
  });
  it("is green only for yes, and names the disks", () => {
    const y = bootFallbackText({ state: "yes", fallbacks: ["usb sda"], reason: "the boot order also tries usb sda" });
    expect(y.tone).toBe("ok");
    expect(y.text).toContain("usb sda");
  });
  it("sits in the Power card above the Reboot button", () => {
    const html = text(<QueryClientProvider client={new QueryClient()}><PowerCard nodeId={1} fallback={{ state: "no", reason: "nothing else" }} /></QueryClientProvider>);
    expect(html).toContain("no other way to start");
    expect(html.indexOf("no other way to start")).toBeLessThan(html.indexOf("Reboot"));
    expect(html).toContain("text-amber-300");
  });
});
