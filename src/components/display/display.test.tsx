import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BarChart, DataGrid, Donut, Gauge, ProgressBar, StatCard, changePercent, filterRows, levelTone, pageOf, percentOf, sortRows } from ".";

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
