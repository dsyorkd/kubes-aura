import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { SecurityFail2ban, SensorsResponse } from "@/api/hooks";
import { Fail2banControls, banRequest, bannedText, unbanRequest } from "./Fail2ban";
import { SensorsView, cpuText, governorChoices, governorRequest, readingLevel, readingText } from "./Sensors";

const data: SensorsResponse = {
  pi: true,
  warnings: ["cpu-thermal is at 82.0 °C, above its warning level"],
  readings: [
    { source: "thermal_zone0", name: "cpu-thermal", kind: "temperature", value: 82, high: 80, critical: 90 },
    { source: "hwmon2", name: "fan1", kind: "fan", value: 2400 },
    { source: "hwmon3", name: "in0", kind: "voltage", value: 11.9512 },
  ],
  throttle: { known: true, raw: "0x50005", now: ["under-voltage"], since_boot: ["under-voltage", "throttled"] },
  cpu: { known: true, current_khz: 1500000, min_khz: 600000, max_khz: 1800000, governor: "ondemand" },
  supplies: [{ name: "BAT0", type: "Battery", status: "Discharging", capacity_percent: 40, online: false, online_known: true }, { name: "AC", type: "Mains", capacity_percent: -1, online_known: false }],
};
const wrap = (el: JSX.Element) => renderToString(<QueryClientProvider client={new QueryClient()}>{el}</QueryClientProvider>);

describe("sensors", () => {
  it("writes readings with units and compares them with the chip's own limits", () => {
    expect(readingText(data.readings![0])).toBe("82 °C");
    expect(readingText(data.readings![1])).toBe("2400 RPM");
    expect(readingText(data.readings![2])).toBe("11.951 V");
    expect(readingLevel(data.readings![0])).toBe("high");
    expect(readingLevel({ value: 95, high: 80, critical: 90 })).toBe("critical");
    expect(readingLevel(data.readings![1])).toBe("ok");
  });
  it("shows a reading of exactly zero as a number and only a missing value as unknown", () => {
    expect(readingText({ kind: "fan", value: 0 })).toBe("0 RPM");
    expect(readingText({ kind: "fan" })).toBe("–");
    expect(readingLevel({ value: 0, high: 80, critical: 90 })).toBe("ok");
    const t = wrap(<SensorsView data={{ readings: [{ source: "hwmon2", name: "fan1", kind: "fan", value: 0 }], supplies: [{ name: "BAT0", type: "Battery", capacity_percent: 0, online: false, online_known: true }, { name: "UPS", capacity_percent: -1, online_known: false }] }} />);
    expect(t).toContain("0 RPM");
    expect(t).toContain("0%");
  });
  it("says the processor speed in words", () => {
    expect(cpuText(data.cpu)).toBe("1500 MHz now (range 600 MHz to 1800 MHz), governor ondemand");
    expect(cpuText({ known: false })).toBe("");
  });
  it("shows warnings, firmware flags, readings, supplies and an unknown plug state", () => {
    const t = wrap(<SensorsView data={data} />);
    expect(t).toContain("above its warning level");
    expect(t).toContain("under-voltage");
    expect(t).toContain("0x50005");
    expect(t).toContain("cpu-thermal");
    expect(t).toContain("(high)");
    expect(t).toContain("could not tell");
    expect(t).toContain("BAT0");
  });
  it("says so when there are no sensors and leaves out the firmware card off a Pi", () => {
    const t = wrap(<SensorsView data={{ readings: [], pi: false }} />);
    expect(t).toContain("reports no temperature");
    expect(t).not.toContain("Power and heat");
  });
});

describe("banned addresses", () => {
  const f2b: SecurityFail2ban = { installed: true, active: true, jails: [{ name: "sshd", currently_banned: 150, total_banned: 400, banned_ips: ["203.0.113.9"], banned_truncated: true }, { name: "lab", currently_banned: 0 }] };
  it("builds ban and unban requests", () => {
    expect(banRequest("sshd", " 203.0.113.9 ")).toEqual({ kind: "security", security_action: "fail2ban_ban", security_jail: "sshd", security_ip: "203.0.113.9" });
    expect(banRequest("sshd", " ")).toBeNull();
    expect(unbanRequest("sshd", "203.0.113.9")).toMatchObject({ security_action: "fail2ban_unban", security_ip: "203.0.113.9" });
  });
  it("says when only the first addresses are listed", () => {
    expect(bannedText(f2b.jails![0])).toBe("150 banned now, the first 1 are listed");
    expect(bannedText(f2b.jails![1])).toBe("nobody is banned now");
  });
  it("lists each jail with a way to let an address back in, and shows nothing when fail2ban is not running", () => {
    const t = wrap(<Fail2banControls nodeId={1} data={f2b} />);
    expect(t).toContain("sshd");
    expect(t).toContain("203.0.113.9");
    expect(t).toContain("Let back in");
    expect(t).toContain("Review ban");
    expect(wrap(<Fail2banControls nodeId={1} data={{ installed: true, active: false }} />)).toBe("");
  });
  it("offers the governors the node lists, except the one in use and userspace", () => {
    const cpu = { known: true, governor: "ondemand", available_governors: ["conservative", "ondemand", "userspace", "powersave", "performance"] };
    expect(governorChoices(cpu)).toEqual(["conservative", "powersave", "performance"]);
    expect(governorChoices({ known: true })).toEqual([]);
    expect(governorChoices(undefined)).toEqual([]);
    expect(governorRequest("powersave")).toEqual({ kind: "cpu", cpu_action: "set_governor", cpu_governor: "powersave" });
    expect(governorRequest("-a")).toBeNull();
    expect(governorRequest("a b")).toBeNull();
    expect(governorRequest("")).toBeNull();
  });
  it("shows the governor buttons only when the page may change the node", () => {
    const d: SensorsResponse = { readings: [], cpu: { known: true, current_khz: 1500000, governor: "ondemand", available_governors: ["ondemand", "powersave"] } };
    const withNode = wrap(<SensorsView data={d} nodeId={1} />);
    expect(withNode).toContain("Use powersave");
    expect(withNode).not.toContain("Use ondemand");
    expect(withNode).toContain("until the node restarts");
    expect(wrap(<SensorsView data={d} />)).not.toContain("Use powersave");
  });
});
