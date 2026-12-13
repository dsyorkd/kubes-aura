import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./client";
import { pollInterval } from "./live";
import type { Cluster, GPIODevice, PiNode, SystemMetrics } from "./types";

/** Route params can be NaN/0; don't fire requests for those. */
export const valid = (id: number) => Number.isInteger(id) && id > 0;


export const useNodes = () =>
  useQuery({
    queryKey: ["nodes"],
    queryFn: () => api.get<{ nodes: PiNode[]; total: number }>("/nodes?limit=200"),
    refetchInterval: pollInterval,
  });

export const useNode = (id: number) =>
  useQuery({ queryKey: ["nodes", id], queryFn: () => api.get<PiNode>(`/nodes/${id}`), enabled: valid(id), refetchInterval: pollInterval });

export const useNodeGPIO = (id: number) =>
  useQuery({
    queryKey: ["nodes", id, "gpio"],
    queryFn: () => api.get<{ devices: GPIODevice[] }>(`/nodes/${id}/gpio`),
    enabled: valid(id),
    refetchInterval: pollInterval,
  });

export const useClusters = () =>
  useQuery({
    queryKey: ["clusters"],
    queryFn: () => api.get<{ clusters: Cluster[]; total: number }>("/clusters?limit=200"),
    refetchInterval: pollInterval,
  });

export const useCluster = (id: number) =>
  useQuery({ queryKey: ["clusters", id], queryFn: () => api.get<Cluster>(`/clusters/${id}`), enabled: valid(id) });

export const useClusterNodes = (id: number) =>
  useQuery({
    queryKey: ["clusters", id, "nodes"],
    queryFn: () => api.get<{ nodes: PiNode[] }>(`/clusters/${id}/nodes`),
    enabled: valid(id),
    refetchInterval: pollInterval,
  });

export const useMetrics = () =>
  useQuery({ queryKey: ["metrics"], queryFn: () => api.get<SystemMetrics>("/system/metrics"), refetchInterval: pollInterval });

export function useWriteGPIO(nodeId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, value }: { id: number; value: number }) => api.post(`/gpio/${id}/write`, { value }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["nodes", nodeId, "gpio"] }),
  });
}

export function useDeleteNode() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.del(`/nodes/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["nodes"] }),
  });
}
