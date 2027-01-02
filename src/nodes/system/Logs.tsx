import { useState } from "react";
import { useLogs, type LogEntry, type LogFilter, type LogsResponse } from "@/api/hooks";
import { Button, Card, Empty, ErrorState } from "@/components/ui";
import { AgentTooOld, isAgentTooOld } from "./NodeSystem";

export const PRIORITIES: [number, string][] = [[-1, "everything"], [6, "info and worse"], [4, "warnings and worse"], [3, "errors and worse"], [2, "critical and worse"]];
export const WINDOWS: [string, string][] = [["15m", "15 minutes"], ["1h", "1 hour"], ["6h", "6 hours"], ["1d", "1 day"], ["7d", "7 days"]];
const NAMES = ["emergency", "alert", "critical", "error", "warning", "notice", "info", "debug"];

/** The word for a journal priority (0 is the most serious). */
export function priorityName(p: number): string { return NAMES[p] ?? "unknown"; }

/** The filter to ask for. A priority of -1 means no limit, and an empty box means no filter. */
export function logFilter(f: { unit: string; priority: number; since: string; boot: string; kernel: boolean; text: string }): LogFilter {
  return { unit: f.unit.trim() || undefined, priority: f.priority, since: f.since, boot: f.boot || undefined, kernel: f.kernel || undefined, text: f.text.trim() || undefined, lines: 200 };
}

/** One line of the journal, with its time in the viewer's zone. A missing time is said so, never shown as 1970. */
export function logLine(e: LogEntry): string {
  const when = e.time_ms > 0 ? new Date(e.time_ms).toLocaleString() : "time unknown";
  return `${when}  ${priorityName(e.priority)}  ${e.source || "–"}  ${e.message}`;
}

const tone = (p: number) => (p <= 3 ? "text-rose-300" : p === 4 ? "text-amber-300" : "text-slate-300");

export function LogsView({ data }: { data: LogsResponse }) {
  if (data.entries.length === 0) return <Empty>Nothing matched.</Empty>;
  return (
    <div>
      <ul className="max-h-[32rem] overflow-auto rounded border border-slate-800 bg-slate-950 p-2 font-mono text-xs">
        {data.entries.map((e, i) => <li key={i} className={`whitespace-pre-wrap break-all ${tone(e.priority)}`}>{logLine(e)}</li>)}
      </ul>
      {data.truncated && <p className="mt-2 text-xs text-slate-500">Only the newest {data.entries.length} lines are shown. Narrow the time, the unit or the text to see others.</p>}
    </div>
  );
}

/** Reads the node's journal when asked, with the filters the person set. */
export function LogsCard({ nodeId }: { nodeId: number }) {
  const [unit, setUnit] = useState("");
  const [priority, setPriority] = useState(-1);
  const [since, setSince] = useState("1h");
  const [boot, setBoot] = useState("current");
  const [kernel, setKernel] = useState(false);
  const [text, setText] = useState("");
  const [asked, setAsked] = useState<LogFilter | null>(null);
  const q = useLogs(nodeId, asked);
  const field = "rounded border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-slate-100";
  return (
    <Card title="Logs">
      <div data-unguarded className="flex flex-wrap items-center gap-2">
        <input aria-label="Unit" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="unit, e.g. ssh.service" className={`w-48 ${field}`} />
        <input aria-label="Text to look for" value={text} onChange={(e) => setText(e.target.value)} placeholder="text" className={`w-40 ${field}`} />
        <select aria-label="Seriousness" value={priority} onChange={(e) => setPriority(Number(e.target.value))} className={field}>{PRIORITIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <select aria-label="How far back" value={since} onChange={(e) => setSince(e.target.value)} className={field}>{WINDOWS.map(([v, l]) => <option key={v} value={v}>last {l}</option>)}</select>
        <select aria-label="Which start" value={boot} onChange={(e) => setBoot(e.target.value)} className={field}>
          <option value="current">since this start</option><option value="previous">the start before</option><option value="all">all starts</option>
        </select>
        <label className="flex items-center gap-1 text-sm text-slate-300"><input type="checkbox" checked={kernel} onChange={(e) => setKernel(e.target.checked)} /> kernel only</label>
        <Button disabled={q.isFetching} onClick={() => setAsked(logFilter({ unit, priority, since, boot, kernel, text }))}>{asked ? "Read again" : "Read the logs"}</Button>
      </div>
      <div className="mt-3">
        {isAgentTooOld(q.error) ? <AgentTooOld /> : q.error ? <ErrorState error={q.error} /> : q.isFetching ? <Empty>Reading the journal…</Empty> : q.data ? <LogsView data={q.data} /> : <Empty>Choose what to look for, then read the logs.</Empty>}
      </div>
    </Card>
  );
}
