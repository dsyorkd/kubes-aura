import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import type { NetObject, Suggestion } from "@/api/types";

const KEY = ["network", "objects"];

/** The server sends null for an empty list or map; give the UI the empty value instead. */
export const cleanObject = (o: NetObject): NetObject => ({ ...o, links: o.links ?? [], config: o.config ?? {} });

export const useNetObjects = () =>
  useQuery({ queryKey: KEY, queryFn: async () => ((await api.get<{ objects: NetObject[] | null }>("/network/objects")).objects ?? []).map(cleanObject) });

export function useNetObjectMutations() {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: KEY });
  type Draft = Partial<NetObject> & Pick<NetObject, "kind" | "name">;
  return {
    create: useMutation({ mutationFn: (o: Draft) => api.post<NetObject>("/network/objects", o), onSuccess: refresh }),
    update: useMutation({ mutationFn: (o: Draft & { id: number }) => api.put<NetObject>(`/network/objects/${o.id}`, o), onSuccess: refresh }),
    remove: useMutation({ mutationFn: (id: number) => api.del<void>(`/network/objects/${id}`), onSuccess: refresh }),
    commit: useMutation({ mutationFn: () => api.post<{ saved: number }>("/network/plan/commit"), onSuccess: refresh }),
    discard: useMutation({ mutationFn: () => api.post<{ discarded: number }>("/network/plan/discard"), onSuccess: refresh }),
  };
}

export const useSuggest = () =>
  useMutation({ mutationFn: (req: { kind: string; type?: string; parent_id?: number }) => api.post<Suggestion>("/network/suggest", req) });
