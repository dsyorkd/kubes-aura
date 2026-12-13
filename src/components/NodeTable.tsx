import { Link } from "react-router-dom";
import type { PiNode } from "@/api/types";
import { Empty, StatusBadge, fmtBytes, fmtTime } from "./ui";

export default function NodeTable({ nodes }: { nodes: PiNode[] }) {
  if (nodes.length === 0) return <Empty>No nodes yet.</Empty>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs uppercase text-slate-500">
          <tr>{["Name", "Status", "Role", "IP", "Model", "Memory", "Last seen"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {nodes.map((n) => (
            <tr key={n.id}>
              <td className="px-3 py-2 font-medium"><Link className="hover:underline" to={`/nodes/${n.id}`}>{n.name}</Link></td>
              <td className="px-3 py-2"><StatusBadge status={n.status} /></td>
              <td className="px-3 py-2">{n.role}</td>
              <td className="px-3 py-2 font-mono">{n.ip_address}</td>
              <td className="px-3 py-2">{n.model || "–"}</td>
              <td className="px-3 py-2">{fmtBytes(n.memory)}</td>
              <td className="px-3 py-2">{fmtTime(n.last_seen)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
