import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import { pollInterval } from "@/api/live";
import type { NetChange, NetChangeKind, NetObject, ProxmoxCert, ProxmoxStatus, ProxmoxTest, Suggestion, UnifiStatus, UnifiTest } from "@/api/types";

const KEY = ["network", "objects"];

/** The server sends null for an empty list or map; give the UI the empty value instead. */
export const cleanObject = (o: NetObject): NetObject => ({ ...o, links: o.links ?? [], config: o.config ?? {} });

export const fetchNetObjects = async () => ((await api.get<{ objects: NetObject[] | null }>("/network/objects")).objects ?? []).map(cleanObject);

export const useNetObjects = () => useQuery({ queryKey: KEY, queryFn: fetchNetObjects });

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

const UNIFI = "/network/integrations/unifi";

export const useUnifi = (enabled: boolean) =>
  useQuery({ queryKey: ["network", "unifi"], queryFn: () => api.get<UnifiStatus>(UNIFI), enabled });

export function useUnifiMutations() {
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["network", "unifi"] });
    qc.invalidateQueries({ queryKey: ["network", "map"] });
  };
  return {
    save: useMutation({
      mutationFn: (b: { url: string; api_key?: string; insecure_tls: boolean; forget_pin?: boolean }) => api.put<UnifiStatus>(UNIFI, b),
      onSuccess: refresh,
    }),
    forget: useMutation({ mutationFn: () => api.del<void>(UNIFI), onSuccess: refresh }),
    test: useMutation({ mutationFn: () => api.post<UnifiTest>(`${UNIFI}/test`), onSuccess: refresh }),
  };
}

const PROXMOX = "/network/integrations/proxmox";

export const useProxmox = (enabled: boolean) =>
  useQuery({ queryKey: ["network", "proxmox"], queryFn: () => api.get<ProxmoxStatus>(PROXMOX), enabled });

export function useProxmoxMutations() {
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["network", "proxmox"] });
    qc.invalidateQueries({ queryKey: ["network", "map"] });
  };
  return {
    save: useMutation({
      mutationFn: (b: { url: string; token_id: string; secret?: string; fingerprint?: string }) => api.put<ProxmoxStatus>(PROXMOX, b),
      onSuccess: refresh,
    }),
    forget: useMutation({ mutationFn: () => api.del<void>(PROXMOX), onSuccess: refresh }),
    test: useMutation({ mutationFn: () => api.post<ProxmoxTest>(`${PROXMOX}/test`), onSuccess: refresh }),
    // Only a handshake: nothing secret is sent.
    certificate: useMutation({ mutationFn: (url: string) => api.post<ProxmoxCert>(`${PROXMOX}/certificate`, { url }) }),
  };
}

const changesKey = (cluster: number) => ["clusters", cluster, "network", "changes"];
const changesPath = (cluster: number) => `/clusters/${cluster}/network/changes`;

/** A cluster's staged, applied and settled network changes. */
export const useClusterChanges = (cluster: number) =>
  useQuery({
    queryKey: changesKey(cluster),
    queryFn: () => api.get<{ changes: NetChange[] | null }>(changesPath(cluster)).then((r) => r.changes ?? []),
    refetchInterval: pollInterval,
  });

export function useClusterChangeMutations(cluster: number) {
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: changesKey(cluster) });
    qc.invalidateQueries({ queryKey: ["network", "map"] });
  };
  const act = (verb: string) => (id: number) => api.post<NetChange>(`${changesPath(cluster)}/${id}/${verb}`);
  return {
    stage: useMutation({ mutationFn: (b: { kind: NetChangeKind; namespace: string }) => api.post<NetChange>(changesPath(cluster), b), onSuccess: refresh }),
    discard: useMutation({ mutationFn: (id: number) => api.del<void>(`${changesPath(cluster)}/${id}`), onSuccess: refresh }),
    apply: useMutation({ mutationFn: (b: { id: number; rollback_seconds: number }) => api.post<NetChange>(`${changesPath(cluster)}/${b.id}/apply`, { rollback_seconds: b.rollback_seconds }), onSuccess: refresh }),
    confirm: useMutation({ mutationFn: act("confirm"), onSuccess: refresh, onError: refresh }),
    revert: useMutation({ mutationFn: act("revert"), onSuccess: refresh, onError: refresh }),
  };
}
