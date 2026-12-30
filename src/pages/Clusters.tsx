import { Link } from "react-router-dom";
import { useClusters } from "@/api/hooks";
import { useAuth } from "@/auth/AuthContext";
import { Card, LinkButton, Empty, ErrorState, Loading, StatusBadge } from "@/components/ui";

export default function Clusters() {
  const { data, isLoading, error } = useClusters();
  const { can } = useAuth();
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Clusters</h1>
        {can("operator") && <LinkButton to="/clusters/new">New cluster</LinkButton>}
      </div>
      {isLoading ? <Loading /> : error ? <ErrorState error={error} /> : (
        <Card>
          {(data?.clusters.length ?? 0) === 0 ? <Empty>No clusters yet.</Empty> : (
            <ul className="divide-y dark:divide-slate-800">
              {data!.clusters.map((c) => (
                <li key={c.id}>
                  <Link
                    to={`/clusters/${c.id}`}
                    className="flex items-center justify-between rounded px-2 py-3 text-sm hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 dark:hover:bg-slate-800/60"
                  >
                    <div>
                      <div className="font-medium">{c.name}</div>
                      <div className="text-slate-500">{c.description || c.master_endpoint || "–"}</div>
                    </div>
                    <StatusBadge status={c.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
