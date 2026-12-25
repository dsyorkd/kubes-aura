import { describe, expect, it } from "vitest";
import { jailResetRequest, jailSetRequest, planNeedsTick, secondsText } from "./Fail2ban";

describe("fail2ban jail settings", () => {
  it("sends one number of one jail", () => {
    expect(jailSetRequest("sshd", "bantime", " 3600 ")).toEqual({ kind: "security", security_action: "fail2ban_set", security_jail: "sshd", jail_setting: "bantime", jail_value: "3600" });
  });
  it("sends nothing for a value that is not a whole number", () => {
    for (const v of ["", "-1", "1.5", "1h", "99999999999"]) expect(jailSetRequest("sshd", "bantime", v)).toBeNull();
    expect(jailSetRequest("", "bantime", "60")).toBeNull();
  });
  it("takes our line out with a reset", () => {
    expect(jailResetRequest("sshd", "maxretry")).toEqual({ kind: "security", security_action: "fail2ban_reset", security_jail: "sshd", jail_setting: "maxretry" });
  });
  it("says a length of time in whole units", () => {
    expect(secondsText(90)).toBe("90 seconds");
    expect(secondsText(60)).toBe("1 minute");
    expect(secondsText(7200)).toBe("2 hours");
    expect(secondsText(86400)).toBe("1 day");
    expect(secondsText(-1)).toBe("permanent");
  });
});

describe("the confirmation tick for a jail setting", () => {
  it("is shown when the node sets needs_ack, or when an older node only says it in a warning, and not otherwise", () => {
    expect(planNeedsTick({ needs_ack: true, warnings: [] })).toBe(true);
    expect(planNeedsTick({ warnings: ["Bans last a year. If you accept this, tick the box and apply."] })).toBe(true);
    expect(planNeedsTick({ warnings: ["Nothing else uses this jail."] })).toBe(false);
    expect(planNeedsTick({})).toBe(false);
    expect(planNeedsTick(undefined)).toBe(false);
  });
});
