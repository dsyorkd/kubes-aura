import { Link, useNavigate } from "react-router-dom";
import type { PiNode } from "@/api/types";
import { Empty, NodeStatusBadge, fmtBytes, fmtTime } from "./ui";

export default function NodeTable({ nodes }: { nodes: PiNode[] }) {
  const navigate = useNavigate();
  if (nodes.length === 0) return <Empty>No nodes yet.</Empty>;
  return (
    <>
    <ul className="divide-y sm:hidden dark:divide-slate-800">
      {nodes.map((n) => (
        <li key={n.id}>
          <Link to={`/nodes/${n.id}`} className="flex items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <div className="break-all font-medium">{n.name}</div>
              <div className="break-words text-xs text-slate-500"><span className="font-mono">{n.ip_address}</span> · {n.role} · {fmtBytes(n.memory)}</div>
              <div className="text-xs text-slate-500">{n.model || "–"} · seen {fmtTime(n.last_seen)}</div>
            </div>
            <NodeStatusBadge status={n.status} />
          </Link>
        </li>
      ))}
    </ul>
    <div className="hidden overflow-x-auto sm:block">
      <table className="w-full text-left text-sm">
        <thead className="text-xs uppercase text-slate-500">
          <tr>{["Name", "Status", "Role", "IP", "Model", "Memory", "Last seen"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y dark:divide-slate-800">
          {nodes.map((n) => (
            <tr key={n.id} className="cursor-pointer dark:hover:bg-slate-800/60" onClick={(e) => { if (!(e.target as HTMLElement).closest("a,button")) navigate(`/nodes/${n.id}`); }}>
              <td className="px-3 py-2 font-medium"><Link className="hover:underline" to={`/nodes/${n.id}`}>{n.name}</Link></td>
              <td className="px-3 py-2"><NodeStatusBadge status={n.status} /></td>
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
    </>
  );
}
