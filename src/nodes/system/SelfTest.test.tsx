import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SelfTestCard, SelfTestView, selfTestRequest, selfTestText } from "./SelfTest";

const disk = { device: "/dev/sda", verdict: "ok" as const, self_test_supported: true };

describe("disk self-test", () => {
  it("builds the request for one whole disk", () => {
    expect(selfTestRequest("/dev/sda", "start_long")).toEqual({ kind: "smart", smart_action: "start_long", smart_dev: "/dev/sda" });
  });
  it("says what a disk reports about its tests", () => {
    expect(selfTestText({ ...disk, self_test_running: true, self_test_percent_left: 40 })).toBe("running, 40% left");
    expect(selfTestText({ ...disk, self_test_running: true, self_test_percent_left: -1 })).toBe("running");
    expect(selfTestText({ ...disk, last_self_test: "Short offline, completed without error, at 12 power-on hours" })).toContain("last: Short offline");
    expect(selfTestText(disk)).toBe("none on record");
    expect(selfTestText({ ...disk, self_test_supported: false })).toBe("no self-test on this disk");
    expect(selfTestText({ ...disk, verdict: "asleep" })).toContain("asleep");
  });
  it("offers a start on an idle disk, a stop on a running one and nothing where it cannot test", () => {
    const html = renderToString(<SelfTestView onChoose={() => {}} disks={[disk, { ...disk, device: "/dev/sdb", self_test_running: true }, { ...disk, device: "/dev/sdc", self_test_supported: false }]} />);
    expect(html).toContain("Short test");
    expect(html).toContain("Long test");
    expect(html).toContain("Stop the test");
    expect(html.match(/Short test/g)).toHaveLength(1);
  });
  it("shows a failed last test in a warning colour and offers no buttons to a viewer", () => {
    const html = renderToString(<SelfTestView disks={[{ ...disk, last_self_test: "Extended, completed: read failure", last_self_test_failed: true }]} />);
    expect(html).toContain("text-rose-300");
    expect(html).not.toContain("Short test");
  });
  it("renders a loading state", () => {
    expect(renderToString(<QueryClientProvider client={new QueryClient()}><SelfTestCard nodeId={1} /></QueryClientProvider>)).toContain("Disk self-test");
  });
});
