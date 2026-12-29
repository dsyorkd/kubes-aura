import { useAuth } from "@/auth/AuthContext";
import { useClusters } from "@/api/hooks";
import { ErrorState, Loading } from "@/components/ui";
import { PlanCard } from "@/updates/PlanCard";
import { RolloutCard } from "@/updates/RolloutCard";
import { isActive, pickRollout, rolloutsToShow } from "@/updates/logic";
import { useRollouts } from "@/updates/hooks";

/**
 * Updates for a whole cluster: package updates on each node and K3s, as one planned rollout, one node at a time, with a way back
 * for every node. Operators can read it; admins change it.
 */
export default function Updates() {
  const { can } = useAuth();
  const rollouts = useRollouts();
  const clusters = useClusters();
  if (rollouts.isLoading || clusters.isLoading) return <Loading />;
  if (rollouts.error) return <ErrorState error={rollouts.error} />;
  const canChange = can("admin");
  const current = pickRollout(rollouts.data);
  const names = (clusters.data?.clusters ?? []).map((c) => c.name);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="aurora-text text-3xl font-bold">Updates</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-400">
          Keep your nodes patched without taking the cluster down. One node at a time: its old versions are saved, it is drained, updated,
          restarted if needed and checked before the next one starts. If something looks wrong, it stops and waits for you.
        </p>
      </div>
      {rolloutsToShow(rollouts.data).map((r) => <RolloutCard key={r.id} r={r} canChange={canChange} />)}
      {(!current || !isActive(current)) && (names.length > 0
        ? <PlanCard key={names.join(",")} clusters={names} canChange={canChange} />
        : <p className="text-sm text-slate-400">Create a cluster first; updates are planned per cluster.</p>)}
    </div>
  );
}
