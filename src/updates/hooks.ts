import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import type { Rollout, UpdatePlanView, UpdateRequest } from "./types";
import { isActive, type RolloutAction } from "./logic";

const KEY = ["updates", "rollouts"];

/** Every rollout, newest first. It is read often while one is going, so the page follows it. */
export const useRollouts = () =>
  useQuery({
    queryKey: KEY,
    queryFn: async () => (await api.get<{ rollouts: Rollout[] | null }>("/updates/rollouts")).rollouts ?? [],
    refetchInterval: (q) => ((q.state.data ?? []).some(isActive) ? 3_000 : 30_000),
  });

/** Plans from fresh facts. It changes nothing on any node. */
export const usePlanUpdate = () => useMutation({ mutationFn: (req: UpdateRequest) => api.post<UpdatePlanView>("/updates/plan", req) });

export function useRolloutMutations() {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: KEY });
  return {
    start: useMutation({ mutationFn: (req: UpdateRequest) => api.post<Rollout>("/updates/rollouts", req), onSettled: refresh }),
    act: useMutation({ mutationFn: ({ id, action }: { id: string; action: RolloutAction }) => api.post(`/updates/rollouts/${id}/${action}`, {}), onSettled: refresh }),
    rollback: useMutation({
      mutationFn: ({ id, node, confirm }: { id: string; node: string; confirm: boolean }) => api.post(`/updates/rollouts/${id}/rollback`, { node, confirm }),
      onSettled: refresh,
    }),
    release: useMutation({ mutationFn: ({ id, node }: { id: string; node: string }) => api.post(`/updates/rollouts/${id}/release`, { node }), onSettled: refresh }),
  };
}
