import { useState } from "react";
import { Card, DataTable, Empty, ErrorState, fmtTime, Loading, StatusBadge } from "@/components/ui";
import { useEvents } from "./hooks";

/** Recent cluster events, newest first: why a pod did not start, why a node went away. */
export default function EventsTab({ clusterId, namespace }: { clusterId: number; namespace: string }) {
  const events = useEvents(clusterId, namespace);
  const [warningsOnly, setWarningsOnly] = useState(false);
  const rows = [...(events.data ?? [])].reverse().filter((e) => !warningsOnly || e.type === "Warning");

  return (
    <Card title="Events" action={
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={warningsOnly} onChange={(e) => setWarningsOnly(e.target.checked)} />
        Warnings only
      </label>
    }>
      {events.isLoading ? <Loading /> : events.error ? <ErrorState error={events.error} /> : rows.length === 0 ? <Empty>No events.</Empty> : (
        <DataTable rows={rows} rowKey={(e) => `${e.namespace}/${e.object}/${e.reason}/${e.last_seen}`} columns={[
          { header: "Type", cell: (e) => <StatusBadge status={e.type === "Warning" ? "failed" : "ready"} label={e.type || "Normal"} /> },
          { header: "Reason", cell: (e) => e.reason },
          { header: "Object", mono: true, cell: (e) => e.object },
          { header: "Message", cell: (e) => e.message },
          { header: "Count", cell: (e) => e.count || 1 },
          { header: "Last seen", cell: (e) => <span className="text-slate-500">{fmtTime(e.last_seen)}</span> },
        ]} />
      )}
    </Card>
  );
}
