import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AccessControlResponse } from "@/api/hooks";
import { AccessControlView, activeText } from "./AccessControl";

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
});
