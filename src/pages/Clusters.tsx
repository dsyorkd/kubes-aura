import { useClusters, useNodes } from "@/api/hooks";
import { useAuth } from "@/auth/AuthContext";
import ClusterCards from "@/components/ClusterCards";
import { Donut, StatCard } from "@/components/display";
import { ErrorState, LinkButton, Loading } from "@/components/ui";
import { GROUP_TONE, clusterCounts, membersByCluster } from "@/lib/clusterState";

export default function Clusters() {
  const { data, isLoading, error } = useClusters();
  const nodes = useNodes(); // for how many nodes each cluster has; the page still works if this fails
  const { can } = useAuth();
  const list = data?.clusters ?? [];
  const counts = clusterCounts(list);
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Clusters</h1>
        {can("operator") && <LinkButton to="/clusters/new">New cluster</LinkButton>}
      </div>
      {isLoading ? <Loading /> : error ? <ErrorState error={error} /> : (
        <>
          {list.length > 0 && (
            <div className="grid grid-cols-2 items-stretch gap-4 md:grid-cols-4">
              <StatCard label="Healthy" value={counts.healthy} tone={counts.healthy > 0 ? "ok" : "muted"} hint={`of ${list.length} cluster${list.length === 1 ? "" : "s"}`} />
              <StatCard label="Needs a look" value={counts.attention} tone={counts.attention > 0 ? "bad" : "muted"} />
              <div className="col-span-2 flex items-center rounded-xl border border-slate-700/60 bg-slate-900/70 p-4">
                <Donut label="Clusters by state" centre={`${counts.healthy}/${list.length}`} slices={[
                  { label: "healthy", value: counts.healthy, tone: GROUP_TONE.healthy },
                  { label: "starting", value: counts.starting, tone: GROUP_TONE.starting },
                  { label: "needs a look", value: counts.attention, tone: GROUP_TONE.attention },
                ]} />
              </div>
            </div>
          )}
          {nodes.error && <p role="status" className="text-xs text-amber-300">Node counts are unavailable right now ({nodes.error instanceof Error ? nodes.error.message : "the node list could not be read"}). The clusters below are still current.</p>}
          <ClusterCards clusters={list} members={nodes.data && !nodes.error ? membersByCluster(nodes.data.nodes) : undefined} />
        </>
      )}
    </div>
  );
}
