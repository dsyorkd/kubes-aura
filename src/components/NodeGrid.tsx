import { Link, useNavigate } from "react-router-dom";
import type { PiNode } from "@/api/types";
import { DataGrid } from "@/components/display";
import { nodeStatusLabel } from "@/lib/fleetState";
import { Empty, NodeStatusBadge, fmtBytes, fmtTime } from "./ui";

/** The node list with search, filters by state and role, sorting and paging. */
export default function NodeGrid({ nodes }: { nodes: PiNode[] }) {
  const navigate = useNavigate();
  if (nodes.length === 0) return <Empty>No nodes yet.</Empty>;
  return (
    <DataGrid
      rows={nodes} rowKey={(n) => String(n.id)} pageSize={20} onRowClick={(n) => navigate(`/nodes/${n.id}`)} empty="No nodes match."
      searchText={(n) => `${n.name} ${n.ip_address} ${n.model} ${n.role} ${n.mac_address}`}
      filters={[{ label: "Status", pick: (n) => nodeStatusLabel(n.status) }, { label: "Role", pick: (n) => n.role }]}
      columns={[
        { header: "Name", sort: (n) => n.name, cell: (n) => <Link className="font-medium hover:underline" to={`/nodes/${n.id}`}>{n.name}</Link> },
        { header: "Status", sort: (n) => n.status, cell: (n) => <NodeStatusBadge status={n.status} /> },
        { header: "Role", sort: (n) => n.role, cell: (n) => n.role },
        { header: "IP", mono: true, sort: (n) => n.ip_address, cell: (n) => n.ip_address },
        { header: "Model", sort: (n) => n.model || "", cell: (n) => n.model || "–" },
        { header: "Memory", sort: (n) => n.memory, cell: (n) => fmtBytes(n.memory) },
        { header: "Last seen", sort: (n) => n.last_seen, cell: (n) => fmtTime(n.last_seen) },
      ]}
    />
  );
}
