import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ProcessesResponse } from "@/api/hooks";
import { ProcessesView, coverageText, rssText } from "./Processes";

const data: ProcessesResponse = {
  known: true, total: 3, read: 3,
  processes: [{ pid: 2, user: "pi", name: "mysqld", state: "S", cmdline: "mysqld --password ***", rss_kb: 2048, threads: 4 }, { pid: 1, user: "root", name: "systemd", state: "S", rss_kb: 1024 }],
};

describe("processes", () => {
  it("says what the list covers: all, the busiest only, or only the first ones read", () => {
    expect(coverageText(data)).toBe("3 processes.");
    expect(coverageText({ ...data, truncated: true })).toBe("The 2 busiest of 3 processes are shown.");
    expect(coverageText({ total: 5000, read: 4000, incomplete: true })).toBe("4000 of 5000 processes were read, so the busiest may be missing.");
  });
  it("shows memory, a missing number as a dash, and hides command lines until asked", () => {
    expect(rssText(2048)).not.toBe("");
    expect(rssText(undefined)).toBe("–");
    const h = renderToString(<ProcessesView data={data} />);
    expect(h).toContain("mysqld");
    expect(h).toContain("systemd");
    expect(h).not.toContain("--password");
  });
  it("treats a missing known flag as not read, and shows warnings", () => {
    const h = renderToString(<ProcessesView data={{ warnings: ["the first 4000 of 9000 processes were read (lowest pids first), so the busiest may not be listed"] }} />);
    expect(h).toContain("could not be read");
    expect(h).toContain("lowest pids first");
  });
  it("renders hostile names as plain text", () => {
    const h = renderToString(<ProcessesView data={{ known: true, processes: [{ pid: 9, name: "<script>alert(1)</script>" }] }} />);
    expect(h).not.toContain("<script>");
    expect(h).toContain("&lt;script&gt;");
  });
});
