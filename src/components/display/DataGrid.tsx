import { useMemo, useRef, useState, type ReactNode } from "react";
import { DataTable, Empty, inputClass as fullWidthInput, type Column } from "../ui";

// The shared field style is full width; the bar sizes its own fields, and two width classes would fight.
const inputClass = fullWidthInput.replace("w-full", "").trim();

export interface GridColumn<T> extends Column<T> {
  /** Makes the column sortable by this value. */
  sort?: (row: T) => string | number;
}
interface Filter<T> { label: string; pick: (row: T) => string }

/** Rows sorted by a column's value; text compares without case and numbers numerically. The input is not changed. */
export function sortRows<T>(rows: T[], key: ((row: T) => string | number) | undefined, desc = false): T[] {
  if (!key) return rows;
  const dir = desc ? -1 : 1;
  return [...rows].sort((a, b) => {
    const x = key(a), y = key(b);
    if (typeof x === "number" && typeof y === "number") return (x - y) * dir;
    return String(x).localeCompare(String(y), undefined, { sensitivity: "base", numeric: true }) * dir;
  });
}

/** Rows whose search text contains every word typed, and whose picked values match each chosen filter ("" means any). */
export function filterRows<T>(rows: T[], query: string, text: ((row: T) => string) | undefined, picks: [(row: T) => string, string][] = []): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter((r) => {
    if (picks.some(([pick, want]) => want && pick(r) !== want)) return false;
    if (!words.length || !text) return true;
    const hay = text(r).toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/** One page of rows and how many pages there are. The page number is kept inside the range. */
export function pageOf<T>(rows: T[], page: number, size: number): { rows: T[]; pages: number; page: number } {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const p = Math.min(Math.max(0, page), pages - 1);
  return { rows: rows.slice(p * size, p * size + size), pages, page: p };
}

/**
 * The shared table for lists that can grow: search, filter dropdowns, a sort choice and paging,
 * around the table that turns into cards on a phone. Without any of those options it is a plain table.
 */
export function DataGrid<T>({ columns, rows, rowKey, searchText, filters = [], pageSize = 25, empty = "Nothing matches.", onRowClick, renderRow, defaultSort }: {
  columns: GridColumn<T>[]; rows: T[]; rowKey: (row: T) => string;
  searchText?: (row: T) => string; filters?: Filter<T>[]; pageSize?: number; empty?: string; onRowClick?: (row: T) => void;
  /**
   * Draws each row itself, as a list item (a list whose rows hold forms), instead of as a table; the columns then only name
   * the sort choices. Every row stays mounted, and one that a search, a filter or the page leaves out gets `hidden`, so
   * whatever was typed in it is kept and the unsaved-edit guard still sees it.
   */
  renderRow?: (row: T, hidden: boolean) => ReactNode;
  /** The header of the column to sort by first; the first sortable column when left out. */
  defaultSort?: string;
}) {
  const sortable = columns.filter((c) => c.sort);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [sortBy, setSortBy] = useState(defaultSort ?? sortable[0]?.header ?? "");
  const [desc, setDesc] = useState(false);
  const [page, setPage] = useState(0);

  // Callers pass new arrays and functions on every render, so read them through a ref and recompute only when the data
  // or the person's choices change; otherwise the sort and filter would rerun on every poll.
  const latest = useRef({ columns, searchText, filters });
  latest.current = { columns, searchText, filters };
  const options = useMemo(() => latest.current.filters.map((f) => [...new Set(rows.map(f.pick))].sort()), [rows]);
  const view = useMemo(() => {
    const { columns: cols, searchText: text, filters: fs } = latest.current;
    const found = filterRows(rows, query, text, fs.map((f) => [f.pick, picked[f.label] ?? ""]));
    return sortRows(found, cols.find((c) => c.sort && c.header === sortBy)?.sort, desc);
  }, [rows, query, picked, sortBy, desc]);
  const shown = pageOf(view, page, pageSize);
  const shownKeys = new Set(shown.rows.map(rowKey));
  const viewKeys = new Set(view.map(rowKey));
  const showBar = !!searchText || filters.length > 0 || sortable.length > 0;
  const reset = <V,>(set: (v: V) => void) => (v: V) => { set(v); setPage(0); };

  return (
    <div className="space-y-3">
      {showBar && (
        <div data-unguarded className="flex flex-wrap items-end gap-2 text-sm">
          {searchText && <input aria-label="Search" placeholder="Search" value={query} onChange={(e) => reset(setQuery)(e.target.value)} className={`${inputClass} mt-0 w-48`} />}
          {filters.map((f, i) => (
            <select key={f.label} aria-label={f.label} value={picked[f.label] ?? ""} onChange={(e) => reset(setPicked)({ ...picked, [f.label]: e.target.value })} className={`${inputClass} mt-0 w-auto`}>
              <option value="">{f.label}: any</option>
              {options[i].map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          ))}
          {sortable.length > 0 && (
            <>
              <select aria-label="Sort by" value={sortBy} onChange={(e) => setSortBy(e.target.value)} className={`${inputClass} mt-0 w-auto`}>
                {sortable.map((c) => <option key={c.header} value={c.header}>Sort: {c.header}</option>)}
              </select>
              <button type="button" aria-pressed={desc} aria-label="Reverse order" onClick={() => setDesc(!desc)} className="rounded-lg border border-slate-600 px-2 py-2 text-xs text-slate-300">{desc ? "Z–A" : "A–Z"}</button>
            </>
          )}
          <span className="ml-auto text-xs text-slate-400">{view.length} of {rows.length}</span>
        </div>
      )}
      {view.length === 0 && <Empty>{empty}</Empty>}
      {renderRow ? (
        <ul>{[...view.filter((r) => shownKeys.has(rowKey(r))), ...view.filter((r) => !shownKeys.has(rowKey(r))), ...rows.filter((r) => !viewKeys.has(rowKey(r)))].map((r) => renderRow(r, !shownKeys.has(rowKey(r))))}</ul>
      ) : view.length > 0 && <DataTable columns={columns} rows={shown.rows} rowKey={rowKey} onRowClick={onRowClick} />}
      {shown.pages > 1 && (
        <div className="flex items-center justify-end gap-3 text-sm text-slate-400">
          <button type="button" disabled={shown.page === 0} onClick={() => setPage(shown.page - 1)} className="rounded border border-slate-600 px-2 py-1 disabled:opacity-40">Previous</button>
          <span>Page {shown.page + 1} of {shown.pages}</span>
          <button type="button" disabled={shown.page >= shown.pages - 1} onClick={() => setPage(shown.page + 1)} className="rounded border border-slate-600 px-2 py-1 disabled:opacity-40">Next</button>
        </div>
      )}
    </div>
  );
}
