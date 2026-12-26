import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { JournalCard, clearLimitsRequest, journalSize, limitsRequest, limitsText } from "./Journal";

const wrap = (el: JSX.Element) => renderToString(<QueryClientProvider client={new QueryClient()}>{el}</QueryClientProvider>);

describe("journal limits", () => {
  it("builds the request from what was typed and leaves an empty box out", () => {
    expect(limitsRequest("512", "")).toEqual({ kind: "journald", journald_action: "set_limits", journald_max_use_mb: 512, journald_max_age_days: undefined, ack_risk: undefined });
    expect(limitsRequest("", "30", true)).toMatchObject({ journald_max_age_days: 30, journald_max_use_mb: undefined, ack_risk: true });
    expect(limitsRequest(" 100 ", "7")).toMatchObject({ journald_max_use_mb: 100, journald_max_age_days: 7 });
  });
  it("sends nothing for values the node would refuse", () => {
    for (const [mb, days] of [["", ""], ["8", ""], ["2000000", ""], ["abc", ""], ["-5", ""], ["1.5", ""], ["", "0"], ["", "4000"], ["", "x"], ["100", "99999999999"]]) {
      expect(limitsRequest(mb, days), `${mb}/${days}`).toBeNull();
    }
    expect(clearLimitsRequest()).toEqual({ kind: "journald", journald_action: "clear_limits" });
  });
  it("says the size and the limits in words", () => {
    expect(journalSize(0)).toBe("unknown");
    expect(journalSize(300 * 1048576)).toBe("300 MB");
    expect(journalSize(3 * 1073741824)).toBe("3.0 GB");
    expect(limitsText({})).toBe("none set from here");
    expect(limitsText({ ours: true, max_use_mb: 512, max_age_days: 30 })).toBe("at most 512 MB, nothing older than 30 days");
    expect(limitsText({ ours: true })).toBe("none set from here");
  });
  it("shows the form only when the node can change the journal, and the remove button only for our limits", () => {
    const on = wrap(<JournalCard nodeId={1} info={{ known: true, disk_bytes: 300 * 1048576, persistent: true, ours: true, max_use_mb: 512, can_change: true, other_files: ["/etc/systemd/journald.conf"] }} />);
    expect(on).toContain("Review these limits");
    expect(on).toContain("Remove the limits");
    expect(on).toContain("takes 300 MB");
    expect(on).toContain("/etc/systemd/journald.conf");
    const plain = wrap(<JournalCard nodeId={1} info={{ known: true, persistent: false, can_change: true }} />);
    expect(plain).not.toContain("Remove the limits");
    expect(plain).toContain("kept in memory");
    expect(wrap(<JournalCard nodeId={1} info={{}} />)).not.toContain("Review these limits");
  });
});
