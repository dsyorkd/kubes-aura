import { useJobs, type JobCron, type JobTimer, type JobsResponse } from "@/api/hooks";
import { Card, Empty, ErrorState } from "@/components/ui";
import { DataGrid } from "@/components/display";
import { AgentTooOld, isAgentTooOld } from "./NodeSystem";
import { JournalCard } from "./Journal";

/** A time the node gave in seconds, or "never" when it gave none. */
export function unixText(s?: number): string {
  return s && s > 0 ? new Date(s * 1000).toLocaleString() : "never";
}

/** Where a timer stands, in words. */
export function timerText(t: JobTimer): string {
  const state = t.enabled === "enabled" ? "on" : t.enabled === "disabled" ? "off" : t.enabled || "unknown";
  const next = t.next_unix ? `next ${unixText(t.next_unix)}` : "no next run";
  return `${state} · ${t.active === "active" ? "waiting" : t.active || "unknown"} · ${next} · last ${unixText(t.last_unix)}`;
}

/** A timer's state as one word for filtering: on, off, or what the node said. */
export function timerState(t: JobTimer): string {
  return t.enabled === "enabled" ? "on" : t.enabled === "disabled" ? "off" : t.enabled || "unknown";
}

/** The crontab line a job came from, so it can be found on the node. */
export function cronSource(c: JobCron): string {
  return c.file ? `${c.file}${c.line ? `:${c.line}` : ""}` : "";
}

/** What the node has scheduled. Read only: nothing here changes a job. */
export function JobsView({ data }: { data: JobsResponse }) {
  const timers = data.timers ?? [], cron = data.cron ?? [], periodic = (data.periodic ?? []).filter((p) => (p.scripts?.length ?? 0) > 0);
  return (
    <div className="space-y-4">
      <Card title="Scheduled jobs">
        <p className="text-sm text-slate-400">What the node runs by itself, read from its own timers and cron files. This is a view only.</p>
        {(data.warnings ?? []).map((w) => <p key={w} className="mt-2 text-sm text-amber-300">{w}</p>)}
        {data.truncated && <p className="mt-2 text-xs text-slate-500">The list was cut short.</p>}
      </Card>
      <Card title="systemd timers">
        {!data.timers_known ? <Empty>This node's timers could not be read.</Empty> : timers.length === 0 ? <Empty>No timers.</Empty> : (
          <DataGrid rows={timers} rowKey={(t) => t.unit} empty="No timer matches." defaultSort="Next run"
            searchText={(t) => `${t.unit} ${t.activates ?? ""} ${t.description ?? ""}`}
            filters={[{ label: "State", pick: (t) => timerState(t) }]}
            columns={[
              { header: "Timer", mono: true, sort: (t) => t.unit, cell: (t) => <>{t.unit}{t.description && <span className="block font-sans text-xs text-slate-400">{t.description}</span>}</> },
              { header: "Runs", mono: true, sort: (t) => t.activates ?? "", cell: (t) => t.activates || "–" },
              { header: "State", sort: (t) => timerState(t), cell: (t) => timerState(t) },
              { header: "Next run", sort: (t) => t.next_unix || Number.MAX_SAFE_INTEGER, cell: (t) => (t.next_unix ? unixText(t.next_unix) : "none") },
              { header: "Last run", sort: (t) => t.last_unix ?? 0, cell: (t) => unixText(t.last_unix) },
            ]} />
        )}
      </Card>
      <Card title="cron">
        {!data.cron_known ? <Empty>No cron files were found on this node.</Empty> : cron.length === 0 ? <Empty>No cron jobs.</Empty> : (
          <DataGrid rows={cron.map((c, i) => ({ ...c, key: `${c.file}:${c.line}:${i}` }))} rowKey={(c) => c.key} empty="No cron job matches." defaultSort="From"
            searchText={(c) => `${c.schedule} ${c.user ?? ""} ${c.command ?? ""} ${cronSource(c)}`}
            filters={[{ label: "User", pick: (c) => c.user || "file owner" }]}
            columns={[
              { header: "Schedule", mono: true, sort: (c) => c.schedule, cell: (c) => c.schedule },
              { header: "User", sort: (c) => c.user || "", cell: (c) => c.user || "the file's owner" },
              { header: "Command", mono: true, cell: (c) => <span className="break-all text-xs">{c.command}</span> },
              { header: "From", mono: true, sort: (c) => cronSource(c), cell: (c) => <span className="text-xs text-slate-500">{cronSource(c)}{c.user_crontab ? " (a user's own crontab)" : ""}</span> },
            ]} />
        )}
        {periodic.length > 0 && (
          <div className="mt-3 text-sm text-slate-300">
            <p className="text-slate-500">Run by the periodic folders</p>
            <ul>{periodic.map((p) => <li key={p.folder}><span className="font-mono">{p.folder}</span>: {p.scripts!.join(", ")}</li>)}</ul>
          </div>
        )}
      </Card>
    </div>
  );
}

export function JobsCard({ nodeId }: { nodeId: number }) {
  const q = useJobs(nodeId);
  if (q.isLoading) return <Card title="Scheduled jobs"><Empty>Reading the scheduled jobs…</Empty></Card>;
  if (isAgentTooOld(q.error)) return <AgentTooOld />;
  if (q.error || !q.data) return <Card title="Scheduled jobs"><ErrorState error={q.error ?? new Error("No answer")} /></Card>;
  return <><JobsView data={q.data} />{q.data.journal && <JournalCard nodeId={nodeId} info={q.data.journal} />}</>;
}
