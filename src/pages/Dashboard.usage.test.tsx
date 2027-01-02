import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { UsageCard } from "@/observability/FleetSummary";

const pts = (endSecondsAgo: number) => Array.from({ length: 6 }, (_, i) => ({ t: Math.round(Date.now() / 1000) - endSecondsAgo - (5 - i) * 60, v: i < 3 ? 20 : 40 }));
const html = (points: { t: number; v: number }[]) =>
  renderToString(<UsageCard label="Fleet CPU" points={points} nodes={points.map((p) => ({ t: p.t, v: 3 }))} range={3600} loading={false} unavailable={false} />).replace(/<!-- -->/g, "");

describe("Fleet usage card", () => {
  it("shows a recent reading with its trend", () => {
    const out = html(pts(60));
    expect(out).toContain("40%");
    expect(out).toContain("up 20 points");
  });

  it("does not show a reading from a quiet fleet as current", () => {
    const out = html(pts(30 * 60));
    expect(out).toContain("No new readings. Last was 40%");
    expect(out).not.toContain("up 20 points");
    expect(out).not.toMatch(/font-mono[^>]*>40%/);
  });
});
