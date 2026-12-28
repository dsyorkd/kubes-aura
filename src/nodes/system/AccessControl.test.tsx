import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AccessControlResponse } from "@/api/hooks";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AccessControlView, activeText, appArmorOffer, appArmorRequest, selinuxModeOffer, selinuxRequest, tickText } from "./AccessControl";

const se: AccessControlResponse = {
  active: "selinux", lsm_known: true, lsms: ["selinux", "yama"],
  selinux: { present: true, mode: "permissive", config_mode: "enforcing", policy_type: "targeted", booleans_known: true, booleans: [{ name: "httpd_can_network_connect", on: true }, { name: "ftp_home_dir" }],
    denials_known: true, denial_count: 3, recent_denials: ["avc: denied { read } for comm=nginx"], ports_known: true, local_ports: [{ label: "ssh_port_t", protocol: "tcp", ports: "2222" }] },
};
const aa: AccessControlResponse = {
  active: "apparmor", lsm_known: true, lsms: ["apparmor"],
  apparmor: { present: true, known: true, enforce_count: 2, complain_count: 1, profiles: [{ name: "/usr/sbin/cupsd", mode: "enforce" }, { name: "snap.foo", mode: "complain" }] },
};

describe("access control", () => {
  it("says which module is active", () => {
    expect(activeText("selinux")).toContain("SELinux");
    expect(activeText("apparmor")).toContain("AppArmor");
    expect(activeText(undefined)).toContain("No SELinux or AppArmor");
    expect(activeText(undefined, false)).toBe("Which security module is active could not be read.");
    expect(activeText("selinux", false)).toContain("SELinux");
  });
  it("shows SELinux modes, the permissive warning, denials, port labels and booleans", () => {
    const h = renderToString(<AccessControlView data={se} />);
    expect(h).toContain("Mode now: permissive");
    expect(h).toContain("next boot: enforcing");
    expect(h).toContain("does not block");
    expect(h).toContain("short-term troubleshooting, not a fix");
    expect(h).toContain("3 access denials since boot");
    expect(h).toContain("ssh_port_t tcp 2222");
    expect(h).toContain("httpd_can_network_connect");
    expect(h).not.toContain("AppArmor</");
  });
  it("shows AppArmor counts and profile modes", () => {
    const h = renderToString(<AccessControlView data={aa} />);
    expect(h).toContain("2 enforcing");
    expect(h).toContain("/usr/sbin/cupsd");
    expect(h).toContain("complain");
    expect(h).not.toContain("SELinux</");
  });
  it("says what could not be read instead of showing zero", () => {
    const h = renderToString(<AccessControlView data={{ selinux: { present: true, mode: "enforcing" } }} />);
    expect(h).toContain("Denials could not be counted");
    expect(h).toContain("They could not be read");
    expect(h).toContain("module list could not be read");
    expect(renderToString(<AccessControlView data={{ apparmor: { present: true } }} />)).toContain("profile list could not be read");
    // The node did not say: nothing is claimed about what is enforcing.
    const unknown = renderToString(<AccessControlView data={{}} />);
    expect(unknown).toContain("Which security module is active could not be read.");
    expect(unknown).not.toContain("No SELinux or AppArmor");
    // The node read the kernel's list and it holds neither module.
    const none = renderToString(<AccessControlView data={{ lsm_known: true, lsms: ["yama"] }} />);
    expect(none).toContain("No SELinux or AppArmor is active on this node.");
  });
  it("offers each AppArmor profile the one switch that fits its mode, and nothing for other modes", () => {
    expect(appArmorOffer("enforce")?.action).toBe("aa_complain");
    expect(appArmorOffer("complain")?.action).toBe("aa_enforce");
    expect(appArmorOffer("kill")).toBeNull();
    expect(appArmorOffer(undefined)).toBeNull();
  });
  it("builds a profile switch only for a name the node would accept", () => {
    expect(appArmorRequest("aa_complain", "/usr/sbin/cupsd")).toEqual({ kind: "mac", mac_action: "aa_complain", mac_name: "/usr/sbin/cupsd", ack_risk: undefined });
    expect(appArmorRequest("aa_enforce", "lsb_release", true)?.ack_risk).toBe(true);
    expect(appArmorRequest("aa_complain", "-r")).toBeNull();
    expect(appArmorRequest("aa_complain", "")).toBeNull();
    expect(appArmorRequest("aa_complain", "/usr/../etc/x")).toBeNull();
    expect(appArmorRequest("aa_complain", "a b")).toBeNull();
  });
  it("shows the switch buttons only when the page knows the node", () => {
    const withNode = renderToString(<QueryClientProvider client={new QueryClient()}><AccessControlView data={aa} nodeId={1} /></QueryClientProvider>);
    expect(withNode).toContain("Put in complain mode");
    expect(withNode).toContain("Put back in enforce mode");
    expect(renderToString(<AccessControlView data={aa} />)).not.toContain("Put in complain mode");
  });
  it("builds SELinux requests only for what the node would accept", () => {
    expect(selinuxRequest("se_permissive")).toEqual({ kind: "mac", mac_action: "se_permissive", ack_risk: undefined });
    expect(selinuxRequest("se_enforce", "", true)?.ack_risk).toBe(true);
    expect(selinuxRequest("se_permissive", "x")).toBeNull();
    expect(selinuxRequest("se_bool_on", "httpd_can_network_connect")).toEqual({ kind: "mac", mac_action: "se_bool_on", mac_name: "httpd_can_network_connect", ack_risk: undefined });
    expect(selinuxRequest("se_bool_off", "")).toBeNull();
    expect(selinuxRequest("se_bool_off", "-P")).toBeNull();
    expect(selinuxRequest("se_bool_off", "a b")).toBeNull();
  });
  it("offers the one mode switch that fits and nothing for an unknown mode", () => {
    expect(selinuxModeOffer("enforcing")?.action).toBe("se_permissive");
    expect(selinuxModeOffer("enforcing")?.label).toContain("Troubleshoot");
    expect(selinuxModeOffer("permissive")?.action).toBe("se_enforce");
    expect(selinuxModeOffer("unknown")).toBeNull();
    expect(selinuxModeOffer("disabled")).toBeNull();
  });
  it("asks for the tick in words that fit the change, and says SELinux enforcing is untried", () => {
    expect(tickText("se_enforce")).toContain("another way into this node");
    expect(tickText("se_enforce")).toContain("not been tried");
    expect(tickText("aa_enforce")).toContain("enforced");
  });
  it("shows the SELinux buttons only when the page knows the node", () => {
    const withNode = renderToString(<QueryClientProvider client={new QueryClient()}><AccessControlView data={se} nodeId={1} /></QueryClientProvider>);
    expect(withNode).toContain("Switch to enforcing until restart");
    expect(withNode).toContain("turn off");
    expect(withNode).toContain("turn on");
    expect(withNode).toContain("lasts until the node restarts");
    const without = renderToString(<AccessControlView data={se} />);
    expect(without).not.toContain("Switch to enforcing");
    expect(without).not.toContain("turn off");
  });
});
