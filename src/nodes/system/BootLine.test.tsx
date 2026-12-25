import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { BootLineView as Data, BootSetting } from "@/api/hooks";
import { BootLineView, BootPreview, TRIAL_HANG_NOTE, bootNeedsAck, bootRequest, bootStateText, nodeIsRestarting, RestartingNote, NotBackNote, RESTART_LIMIT_MS, keepAsking } from "./BootLine";
import { powerRequest } from "./NodeSystem";

const settings: BootSetting[] = [
  { id: "loglevel", description: "How much the kernel prints", range: "0 to 7", running: "", in_file: "", offered: true },
  { id: "mitigations", description: "CPU flaw protection", risk: "off turns the protection against CPU security flaws off.", extra_yes: true, offered: false, not_offered: "this node cannot try a change first" },
  { id: "console", description: "A console", extra_yes: true, in_file: "tty1", running: "tty1", offered: true },
];
const pi: Data = { loader: "raspberrypi", running_line: "root=PARTUUID=x quiet", file_line: "root=PARTUUID=x quiet", one_time: true, state: "none", settings };
const html = (v: Data) => renderToString(<QueryClientProvider client={new QueryClient()}><BootLineView nodeId={1} view={v} /></QueryClientProvider>);

describe("kernel command line", () => {
  it("stages where a one-time boot exists and changes at once where it does not, and says which", () => {
    expect(bootRequest({ one_time: true }, settings[0], " 3 ", false, false, true)).toEqual({ action: "stage", setting: "loglevel", value: "3", remove: undefined, ack_risk: undefined, dry_run: true });
    expect(bootRequest({ one_time: false }, settings[0], "3", false, true, false)).toMatchObject({ action: "set_permanent", ack_risk: true });
    expect(bootRequest({ one_time: true }, settings[0], "", false, false, true)).toBeNull();
    expect(bootRequest({ one_time: true }, settings[0], "", true, false, true)).toMatchObject({ remove: true, value: undefined });
    expect(bootRequest({ one_time: true }, settings[2], "", true, true, true)).toBeNull(); // a console is taken out by naming it
    expect(bootRequest({ one_time: true }, settings[2], "tty1", true, true, true)).toMatchObject({ remove: true, value: "tty1" });
  });
  it("asks for the extra yes for risky settings, and for everything where there is no one-time boot", () => {
    expect(bootNeedsAck({ one_time: true }, settings[0])).toBe(false);
    expect(bootNeedsAck({ one_time: true }, settings[1])).toBe(true);
    expect(bootNeedsAck({ one_time: false }, settings[0])).toBe(true);
  });
  it("shows the running line, the staged one and the warning about a hung trial boot", () => {
    const t = html({ ...pi, state: "staged", staged_line: "root=PARTUUID=x quiet loglevel=3" });
    expect(t).toContain("root=PARTUUID=x quiet");
    expect(t).toContain("A change is staged");
    expect(t).toContain("loglevel=3");
    expect(t).toContain(TRIAL_HANG_NOTE);
    expect(t).toContain("Try it with one reboot");
    expect(t).toContain("Discard the staged change");
  });
  it("offers keeping the line only once the node has come back on it", () => {
    expect(html({ ...pi, state: "worked", staged_line: "x" })).toContain("Keep the new line");
    for (const state of ["staged", "waiting", "not_applied", "none"] as const) expect(html({ ...pi, state, staged_line: "x" })).not.toContain("Keep the new line");
    expect(html({ ...pi, state: "not_applied", staged_line: "x" })).toContain("not on the new line");
    expect(bootStateText({ state: "waiting" })).toContain("trial boot is under way");
  });
  it("hides the settings that cannot be tried, with the reason, and explains the at-once path", () => {
    const t = html({ ...pi, one_time: false, one_time_note: "this Raspberry Pi's bootloader is older than October 2022" });
    expect(t).toContain("Not offered here");
    expect(t).toContain("this node cannot try a change first");
    expect(t).toContain("No one-time boot here");
    expect(t).toContain("cannot try the change first");
    expect(t).toContain("repaired by hand");
  });
  it("shows the old line and how to put it back after a change", () => {
    const t = html({ ...pi, one_time: false, state: "changed", backup_line: "root=PARTUUID=x quiet", restore_help: "If the node does not start: take out its SD card" });
    expect(t).toContain("Put the old line back");
    expect(t).toContain("take out its SD card");
  });
  it("says why a loader is not changed and offers nothing", () => {
    const t = html({ running_line: "root=/dev/sda2 ro", unsupported: "This node uses systemd-boot, which is not changed from this page yet.", settings });
    expect(t).toContain("systemd-boot");
    expect(t).toContain("root=/dev/sda2 ro");
    expect(t).not.toContain("Review");
    expect(t).not.toContain("Try it with one reboot");
  });
  it("previews the line before and after and what applying does", () => {
    const t = renderToString(<BootPreview before="a" after="a b" warnings={["w1"]} oneTime busy={false} onApply={() => {}} onCancel={() => {}} />);
    expect(t).toContain("Stage the change");
    expect(t).toContain("Nothing restarts");
    expect(renderToString(<BootPreview before="a" after="a b" oneTime={false} busy={false} onApply={() => {}} onCancel={() => {}} />)).toContain("Change the line now");
  });
  it("makes the reboot request a trial when the plan is one", () => {
    const plan = { action: "reboot" as const, hostname: "n", warnings: [], comes_back: "yes" as const, comes_back_detail: "", needs_hostname: false, digest: "d", trial: true };
    expect(powerRequest(plan, false, "")).toEqual({ action: "reboot", acknowledge: false, plan_digest: "d", trial: true });
    expect(powerRequest({ ...plan, trial: undefined }, false, "")).not.toHaveProperty("trial");
  });
});

describe("a node that is restarting for a trial boot", () => {
  const answered = 1_000_000;
  it("is not an error while the last answer said the trial boot was under way", () => {
    expect(nodeIsRestarting("waiting", new Error("bad gateway"), answered, answered + 60_000)).toBe(true);
    expect(nodeIsRestarting("waiting", null, answered, answered + 60_000)).toBe(false);
    expect(nodeIsRestarting("staged", new Error("bad gateway"), answered, answered + 60_000)).toBe(false);
    expect(nodeIsRestarting(undefined, new Error("bad gateway"), answered, answered + 60_000)).toBe(false);
    expect(renderToString(<RestartingNote />)).toContain("The node is restarting");
  });
  it("gives up after five minutes, on both sides of the limit, and stops asking", () => {
    expect(nodeIsRestarting("waiting", new Error("x"), answered, answered + RESTART_LIMIT_MS - 1)).toBe(true);
    expect(nodeIsRestarting("waiting", new Error("x"), answered, answered + RESTART_LIMIT_MS)).toBe(false);
    expect(keepAsking("waiting", answered, answered + RESTART_LIMIT_MS - 1)).toBe(true);
    expect(keepAsking("waiting", answered, answered + RESTART_LIMIT_MS)).toBe(false);
    expect(keepAsking("staged", answered, answered + 1)).toBe(false);
    const h = renderToString(<NotBackNote />);
    expect(h).toContain("did not come back");
    expect(h).toContain("goes back to the old setting by itself");
  });
});
