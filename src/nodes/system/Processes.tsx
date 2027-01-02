import { useState } from "react";
import { useProcesses, type ProcessesResponse } from "@/api/hooks";
import { Card, Empty, ErrorState, fmtBytes } from "@/components/ui";
import { isAgentTooOld } from "./NodeSystem";

/** Memory in words. A missing number is 0, which shows as a dash. */
export function rssText(kb?: number): string {
  return fmtBytes((kb ?? 0) * 1024);
}

/** What the node says about the list, in words: every process, or only the first ones it read. */
export function coverageText(d: ProcessesResponse): string {
  const total = d.total ?? 0;
  const read = d.read ?? 0;
  if (d.incomplete) return `${read} of ${total} processes were read, so the busiest may be missing.`;
  if (d.truncated) return `The ${(d.processes ?? []).length} busiest of ${total} processes are shown.`;
  return `${total} processes.`;
}

export function ProcessesView({ data }: { data: ProcessesResponse }) {
  const [filter, setFilter] = useState("");
  const [showCmd, setShowCmd] = useState(false);
  const rows = data.processes ?? [];
  const f = filter.trim().toLowerCase();
  const shown = rows.filter((p) => !f || `${p.name ?? ""} ${p.user ?? ""} ${p.pid ?? ""}`.toLowerCase().includes(f));
  return (
    <Card title="Processes">
      {(data.warnings ?? []).map((w) => <p key={w} className="text-sm text-amber-300">{w}</p>)}
      {!data.known ? <Empty>This node's processes could not be read.</Empty> : (
        <>
          <p className="text-sm text-slate-400">{coverageText(data)}</p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <input data-unguarded aria-label="Filter processes" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="filter by name, owner or number" className="w-64 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-slate-100" />
            <label className="flex items-center gap-1 text-sm text-slate-300">
              <input data-unguarded type="checkbox" checked={showCmd} onChange={(e) => setShowCmd(e.target.checked)} /> Show command lines
            </label>
          </div>
          {showCmd && <p className="mt-1 text-xs text-slate-500">Common secret shapes are hidden in command lines (passwords in URLs, --password style flags, Bearer values). Others are not, so treat them as private.</p>}
          {shown.length === 0 ? <Empty>No processes match.</Empty> : (
            <table className="mt-2 w-full text-left text-sm">
              <thead className="text-xs text-slate-500"><tr><th className="pr-3">PID</th><th className="pr-3">Owner</th><th className="pr-3">Name</th><th className="pr-3">State</th><th className="pr-3">Memory</th><th className="pr-3">Threads</th></tr></thead>
              <tbody>
                {shown.map((p, i) => (
                  <tr key={`${p.pid ?? i}`} className="border-t border-slate-800 align-top">
                    <td className="pr-3 font-mono text-slate-400">{p.pid ?? 0}</td>
                    <td className="pr-3 text-slate-300">{p.user}</td>
                    <td className="pr-3 text-slate-100">{p.name}{showCmd && p.cmdline && <div className="break-all font-mono text-xs text-slate-500">{p.cmdline}</div>}</td>
                    <td className="pr-3 text-slate-400">{p.state}</td>
                    <td className="pr-3 text-slate-300">{rssText(p.rss_kb)}</td>
                    <td className="pr-3 text-slate-400">{p.threads ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </Card>
  );
}

export function ProcessesCard({ nodeId }: { nodeId: number }) {
  const q = useProcesses(nodeId);
  if (q.isLoading) return <Card title="Processes"><Empty>Reading the processes…</Empty></Card>;
  if (isAgentTooOld(q.error)) return null;
  if (q.error || !q.data) return <Card title="Processes"><ErrorState error={q.error ?? new Error("No answer")} /></Card>;
  return <ProcessesView data={q.data} />;
}
