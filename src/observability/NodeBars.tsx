import { useNodeReadings } from "@/api/hooks";
import type { PiNode } from "@/api/types";
import { BarChart, levelTone } from "@/components/display";
import { barsFor, splitReadings } from "./readingSplit";

/**
 * CPU and memory of every node side by side, from the last reading the controller already holds (one request for all
 * nodes). Nodes with nothing current are listed in words under the charts and never drawn as an empty bar.
 * Left out when the controller has no such route (an older one) or there are no nodes.
 */
export function NodeBars({ nodes, nowMs }: { nodes: PiNode[]; nowMs?: number }) {
  const q = useNodeReadings();
  if (q.error || nodes.length === 0) return null;
  if (!q.data) return <p className="text-xs text-slate-500">{q.isLoading ? "Loading readings by node" : ""}</p>;
  const { current, quiet } = splitReadings(nodes, q.data.nodes ?? [], nowMs);
  const chart = (title: string, key: "cpu" | "memory") => {
    const bars = barsFor(current, key).map((b) => ({ ...b, tone: levelTone(b.value), text: `${Math.round(b.value)}%` }));
    return (
      <div>
        <h3 className="mb-2 text-sm font-medium text-slate-300">{title} by node</h3>
        {bars.length === 0 ? <p className="text-sm text-slate-500">Nothing current to show.</p> : <BarChart label={`${title} by node`} bars={bars} max={100} />}
      </div>
    );
  };
  return (
    <div className="space-y-3">
      <div className="grid gap-6 md:grid-cols-2">{chart("CPU", "cpu")}{chart("Memory", "memory")}</div>
      {quiet.length > 0 && (
        <ul aria-label="Nodes without a current reading" className="space-y-1 text-xs text-slate-500">
          {quiet.map((q2) => <li key={q2.id}><span className="font-medium text-slate-400">{q2.name}</span>: {q2.text}</li>)}
        </ul>
      )}
    </div>
  );
}
