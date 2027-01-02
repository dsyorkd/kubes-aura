import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BarChart, DataGrid, Donut, Gauge, ProgressBar, RangePicker, StatCard, changePercent, filterRows, levelTone, pageOf, percentOf, sortRows } from ".";

describe("tone helpers", () => {
  it("never divides by zero and clamps", () => {
    expect(percentOf(5, 0)).toBe(0);
    expect(percentOf(150, 100)).toBe(100);
    expect(percentOf(-3, 100)).toBe(0);
    expect(changePercent(5, 0)).toBeUndefined();
    expect(changePercent(15, 10)).toBe(50);
  });
  it("colours by how full", () => {
    expect([levelTone(10), levelTone(70), levelTone(95)]).toEqual(["ok", "warn", "bad"]);
  });
});

describe("grid logic", () => {
  const rows = [{ n: "b10", v: 2 }, { n: "B2", v: 9 }, { n: "a", v: 5 }];
  it("sorts text naturally and numbers numerically without changing the input", () => {
    expect(sortRows(rows, (r) => r.n).map((r) => r.n)).toEqual(["a", "B2", "b10"]);
    expect(sortRows(rows, (r) => r.v, true).map((r) => r.v)).toEqual([9, 5, 2]);
    expect(rows[0].n).toBe("b10");
  });
  it("filters by every word and by dropdown", () => {
    expect(filterRows(rows, "b 1", (r) => r.n)).toHaveLength(1);
    expect(filterRows(rows, "", undefined, [[(r) => (r.v > 4 ? "big" : "small"), "big"]])).toHaveLength(2);
  });
  it("keeps the page in range", () => {
    expect(pageOf([1, 2, 3, 4, 5], 9, 2)).toEqual({ rows: [5], pages: 3, page: 2 });
    expect(pageOf([], -1, 2).pages).toBe(1);
  });
});

describe("rendering", () => {
  it("labels charts for screen readers", () => {
    expect(renderToString(<ProgressBar value={50} label="Disk" />)).toContain('aria-valuenow="50"');
    expect(renderToString(<Gauge value={80} label="CPU" />)).toContain("CPU: 80%");
    expect(renderToString(<Donut label="Nodes" slices={[{ label: "ready", value: 3, tone: "ok" }, { label: "failed", value: 0, tone: "bad" }]} />)).toContain("3 ready");
    expect(renderToString(<BarChart label="Pods" bars={[{ label: "a", value: 4 }]} />)).toContain("a: 4");
  });
  it("shows a falling error count as good", () => {
    const out = renderToString(<StatCard label="Errors" value={2} change={-20} goodWhen="down" />);
    expect(out).toContain("text-emerald-300");
    expect(out).toContain("down 20 percent");
  });
  it("renders a grid with search and paging", () => {
    const rows = Array.from({ length: 30 }, (_, i) => ({ id: `n${i}`, name: `node-${i}` }));
    const out = renderToString(<DataGrid rows={rows} rowKey={(r) => r.id} searchText={(r) => r.name} columns={[{ header: "Name", cell: (r) => r.name, sort: (r) => r.name }]} />);
    const text = out.replace(/<!-- -->/g, "");
    expect(text).toContain("Page 1 of 2");
    expect(text).toContain("30 of 30");
  });
});

describe("RangePicker", () => {
  const opts = [{ label: "10 min", seconds: 600 }, { label: "1 hour", seconds: 3600 }];
  it("marks the chosen range as pressed and names the group", () => {
    const html = renderToString(<RangePicker value={3600} options={opts} onChange={() => {}} label="History range" />);
    expect(html).toContain('aria-label="History range"');
    expect(html).toMatch(/aria-pressed="true"[^>]*>1 hour/);
    expect(html).toMatch(/aria-pressed="false"[^>]*>10 min/);
  });
});

describe("StatCard change unit", () => {
  it("says points for a change in a percentage", () => {
    const html = renderToString(<StatCard label="Fleet CPU" value="40%" change={-5} changeUnit=" pts" goodWhen="down" />);
    expect(html).toContain("5 points");
    expect(html).toContain("5 pts");
    expect(html).toContain("text-emerald-300"); // down is good for CPU
  });
});

describe("StatCard compact", () => {
  it("uses a smaller number only when asked", () => {
    expect(renderToString(<StatCard label="Network in" value="2.2 Mbit/s" compact />)).toContain("text-xl");
    expect(renderToString(<StatCard label="Nodes" value="4" />)).toContain("text-3xl");
  });
});

describe("Gauge text size", () => {
  it("keeps short text at full size and shrinks long text so it fits inside the ring", async () => {
    const { gaugeTextSize, Gauge } = await import("./index");
    const { renderToString } = await import("react-dom/server");
    expect(gaugeTextSize("45%")).toBe(18);
    expect(gaugeTextSize("100%")).toBe(18);
    const long = gaugeTextSize("123.4 MB");
    expect(long).toBeLessThan(18);
    expect(long * 0.62 * "123.4 MB".length).toBeLessThanOrEqual(62); // the text is about 0.62 of its size wide per character
    expect(gaugeTextSize("1234.5 MiB")).toBeGreaterThanOrEqual(9);
    const out = renderToString(<Gauge label="Memory in use" value={40} text="123.4 MB" />);
    expect(out).toContain(`font-size:${long}px`);
  });
});
