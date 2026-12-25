import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { JobsResponse } from "@/api/hooks";
import { JobsView, cronSource, timerText, unixText } from "./Jobs";
import { LogsView, logFilter, logLine, priorityName } from "./Logs";

const jobs: JobsResponse = {
  timers_known: true, cron_known: true,
  timers: [
    { unit: "backup.timer", activates: "backup.service", description: "Nightly backup", enabled: "enabled", active: "active", next_unix: 1798000000, last_unix: 0 },
    { unit: "old.timer", enabled: "masked", active: "inactive" },
  ],
  cron: [{ schedule: "*/5 * * * *", user: "root", command: "/usr/local/bin/job --now", file: "/etc/cron.d/job", line: 2 }, { schedule: "@daily", command: "x", file: "/var/spool/cron/crontabs/ana", user_crontab: true }],
  periodic: [{ folder: "daily", scripts: ["apt-compat"] }, { folder: "hourly" }],
  warnings: ["this systemd is too old to give run times, so they are not shown"],
};

describe("scheduled jobs", () => {
  it("says when a timer runs and never shows a missing time as 1970", () => {
    expect(unixText(0)).toBe("never");
    expect(unixText(undefined)).toBe("never");
    expect(unixText(1798000000)).not.toBe("never");
    expect(timerText(jobs.timers![0])).toContain("on · waiting · next");
    expect(timerText(jobs.timers![1])).toBe("masked · inactive · no next run · last never");
  });
  it("names where a cron line came from", () => {
    expect(cronSource(jobs.cron![0])).toBe("/etc/cron.d/job:2");
    expect(cronSource({ schedule: "@reboot" })).toBe("");
  });
  it("lists timers, cron and only the folders that have scripts", () => {
    const h = renderToString(<JobsView data={jobs} />);
    expect(h).toContain("backup.timer");
    expect(h).toContain("/usr/local/bin/job --now");
    expect(h).toContain("a user&#x27;s own crontab");
    expect(h).toContain("apt-compat");
    expect(h).not.toContain("hourly");
    expect(h).toContain("too old");
  });
  it("says so when nothing could be read", () => {
    const h = renderToString(<JobsView data={{ timers_known: false, cron_known: false }} />);
    expect(h).toContain("could not be read");
    expect(h).toContain("No cron files");
  });
});

describe("logs", () => {
  it("builds the filter, leaving out what is empty", () => {
    expect(logFilter({ unit: " ssh.service ", priority: 3, since: "6h", boot: "previous", kernel: true, text: " fail " }))
      .toEqual({ unit: "ssh.service", priority: 3, since: "6h", boot: "previous", kernel: true, text: "fail", lines: 200 });
    expect(logFilter({ unit: "", priority: -1, since: "1h", boot: "", kernel: false, text: "" })).toEqual({ unit: undefined, priority: -1, since: "1h", boot: undefined, kernel: undefined, text: undefined, lines: 200 });
  });
  it("shows priority 0 as emergency and an unknown time as unknown", () => {
    expect(priorityName(0)).toBe("emergency");
    expect(priorityName(9)).toBe("unknown");
    expect(logLine({ time_ms: 0, priority: 0, source: "kernel", message: "boom" })).toBe("time unknown  emergency  kernel  boom");
  });
  it("says when the view was cut and when nothing matched", () => {
    expect(renderToString(<LogsView data={{ entries: [], truncated: false, scanned: 10 }} />)).toContain("Nothing matched");
    const h = renderToString(<LogsView data={{ entries: [{ time_ms: 1798000000000, priority: 3, source: "sshd", message: "failed" }], truncated: true, scanned: 5000 }} />);
    expect(h).toContain("Only the newest");
    expect(h).toContain("text-rose-300");
  });
});
