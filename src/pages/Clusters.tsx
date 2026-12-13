import { Link } from "react-router-dom";
import { useClusters } from "@/api/hooks";
import { Card, Empty, ErrorState, Loading, StatusBadge } from "@/components/ui";

export default function Clusters() {
  const { data, isLoading, error } = useClusters();
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Clusters</h1>
      {isLoading ? <Loading /> : error ? <ErrorState error={error} /> : (
        <Card>
          {(data?.clusters.length ?? 0) === 0 ? <Empty>No clusters yet.</Empty> : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {data!.clusters.map((c) => (
                <li key={c.id} className="flex items-center justify-between py-3 text-sm">
                  <div>
                    <Link className="font-medium hover:underline" to={`/clusters/${c.id}`}>{c.name}</Link>
                    <div className="text-slate-500">{c.description || c.master_endpoint || "–"}</div>
                  </div>
                  <StatusBadge status={c.status} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
