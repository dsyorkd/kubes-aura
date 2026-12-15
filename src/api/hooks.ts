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

// ---- Mutations -------------------------------------------------------------

export function useCreateCluster() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; description: string }) => api.post<Cluster>("/clusters", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["clusters"] }),
  });
}

export function useDeleteCluster() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.del(`/clusters/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["clusters"] });
      qc.invalidateQueries({ queryKey: ["nodes"] }); // member nodes become unassigned
    },
  });
}

export interface NewNode {
  name: string;
  ip_address: string;
  mac_address: string;
  role: "master" | "worker";
}

export function useCreateNode() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: NewNode) => api.post<PiNode>("/nodes", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["nodes"] }),
  });
}

function useNodeAssignment(op: "provision" | "deprovision") {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, clusterId, role }: { id: number; clusterId?: number; role?: "worker" | "master" }) =>
      api.post(`/nodes/${id}/${op}`, op === "provision" ? { cluster_id: clusterId, ...(role ? { role } : {}) } : undefined),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["nodes"] });
      qc.invalidateQueries({ queryKey: ["clusters"] });
    },
  });
}
export const useProvisionNode = () => useNodeAssignment("provision");
export const useDeprovisionNode = () => useNodeAssignment("deprovision");

export interface JoinToken {
  id: number;
  token: string;
  expires_at: string;
  /** Present when the controller can generate a one-line install command. */
  install_command?: string;
  /** Why there is no install command, or a caveat about the one returned (e.g. no TLS, localhost). */
  install_warning?: string;
  /** Files for a Raspberry Pi OS boot partition, keyed by file name (pi-join.conf, pi-join.sh). Absent on older controllers. */
  boot_files?: Record<string, string>;
}

export const useCreateJoinToken = () =>
  useMutation({
    mutationFn: (body: { description: string; ttl: string; insecure?: boolean; node_name?: string }) => api.post<JoinToken>("/join-tokens", body),
  });

/** Installs a K3s server on the node and makes it the cluster's control plane (202; poll the cluster). */
export function useBootstrapCluster() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ clusterId, nodeId, ha }: { clusterId: number; nodeId: number; ha?: boolean }) =>
      api.post<Cluster>(`/clusters/${clusterId}/bootstrap`, { node_id: nodeId, ...(ha ? { ha: true } : {}) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["clusters"] });
      qc.invalidateQueries({ queryKey: ["nodes"] });
    },
  });
}

export interface NewGPIO {
  name: string;
  node_id: number;
  pin_number: number;
  direction: "input" | "output";
  pull_mode: "none" | "up" | "down";
  device_type: "digital";
}

export function useCreateGPIO(nodeId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: NewGPIO) => api.post<GPIODevice>("/gpio", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["nodes", nodeId, "gpio"] }),
  });
}
