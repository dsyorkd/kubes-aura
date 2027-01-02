import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import { valid } from "@/api/hooks";
import { withSystemConfirm } from "./systemConfirm";
import type {
  AppliedObject, HelmInstall, HelmRelease, KubeEvent, KubeNamespace, KubeObject, KubePod, KubeResourceRef, KubePodDescription, KubeNodeDescription, KubeWorkloadDescription,
  KubeResourceType, KubeService, KubeUsageResult, KubeWorkload,
} from "@/api/types";

const REFRESH = 10_000;
const base = (id: number) => `/clusters/${id}`;
const qs = (namespace: string) => (namespace ? `?namespace=${encodeURIComponent(namespace)}` : "");

export const useNamespaces = (id: number) =>
  useQuery({
    queryKey: ["clusters", id, "k8s", "namespaces"],
    queryFn: () => api.get<{ data: KubeNamespace[] }>(`${base(id)}/k8s/namespaces`).then((r) => r.data),
    enabled: valid(id),
  });

export const usePods = (id: number, namespace: string) =>
  useQuery({
    queryKey: ["clusters", id, "k8s", "pods", namespace],
    queryFn: () => api.get<{ data: KubePod[] }>(`${base(id)}/k8s/pods${qs(namespace)}`).then((r) => r.data),
    enabled: valid(id),
    refetchInterval: REFRESH,
  });

export const useWorkloads = (id: number, namespace: string) =>
  useQuery({
    queryKey: ["clusters", id, "k8s", "workloads", namespace],
    queryFn: () => api.get<{ data: KubeWorkload[] }>(`${base(id)}/k8s/workloads${qs(namespace)}`).then((r) => r.data),
    enabled: valid(id),
    refetchInterval: REFRESH,
  });

export const useKubeServices = (id: number, namespace: string) =>
  useQuery({
    queryKey: ["clusters", id, "k8s", "services", namespace],
    queryFn: () => api.get<{ data: KubeService[] }>(`${base(id)}/k8s/services${qs(namespace)}`).then((r) => r.data),
    enabled: valid(id),
    refetchInterval: REFRESH,
  });

export const podLogsPath = (id: number, pod: KubePod, container: string, tail: number) =>
  `${base(id)}/k8s/pods/${pod.namespace}/${pod.name}/logs?tail=${tail}${container ? `&container=${encodeURIComponent(container)}` : ""}`;

export const usePodLogs = (id: number, pod: KubePod | null, container: string, tail: number) =>
  useQuery({
    queryKey: ["clusters", id, "k8s", "logs", pod?.namespace, pod?.name, container, tail],
    queryFn: () => api.text(podLogsPath(id, pod as KubePod, container, tail)),
    enabled: valid(id) && pod !== null,
    refetchInterval: REFRESH,
  });

export function useDeletePod(id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (pod: KubePod) => withSystemConfirm((h) => api.del(`${base(id)}/k8s/pods/${pod.namespace}/${pod.name}`, h)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["clusters", id, "k8s"] }),
  });
}

export function useApplyManifest(id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { manifest: string; namespace: string }) =>
      withSystemConfirm((h) => api.post<{ applied: AppliedObject[] }>(`${base(id)}/k8s/apply`, body, h)).then((r) => r?.applied ?? []),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["clusters", id, "k8s"] }),
  });
}

export const useHelmReleases = (id: number) =>
  useQuery({
    queryKey: ["clusters", id, "helm"],
    queryFn: () => api.get<{ data: HelmRelease[] }>(`${base(id)}/helm/releases`).then((r) => r.data),
    enabled: valid(id),
    refetchInterval: REFRESH,
  });

export function useInstallChart(id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: HelmInstall) => withSystemConfirm((h) => api.post(`${base(id)}/helm/releases`, body, h)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["clusters", id, "helm"] }),
  });
}

export function useRemoveChart(id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => withSystemConfirm((h) => api.del(`${base(id)}/helm/releases/${name}`, h)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["clusters", id, "helm"] }),
  });
}

/** Fetches the kubeconfig and hands it to the browser as a file download. */
export async function downloadKubeconfig(id: number, clusterName: string) {
  const text = await api.text(`${base(id)}/kubeconfig`);
  const url = URL.createObjectURL(new Blob([text], { type: "application/yaml" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = kubeconfigFilename(clusterName);
  a.click();
  URL.revokeObjectURL(url);
}

/** The bridge the Pi Controller desktop app adds to pages it shows; absent in a browser. */
interface DesktopBridge {
  installKubeconfig(clusterName: string, kubeconfig: string): Promise<{ ok: boolean; cancelled?: boolean; context?: string; file?: string }>;
}
export const desktopBridge = (): DesktopBridge | undefined =>
  (window as unknown as { piDesktop?: DesktopBridge }).piDesktop;

/** Desktop app only: merges the cluster's kubeconfig into ~/.kube/config after the user confirms. Returns a message, or null if cancelled. */
export async function installKubeconfig(id: number, clusterName: string): Promise<string | null> {
  const bridge = desktopBridge();
  if (!bridge) throw new Error("Adding to ~/.kube/config needs the desktop app.");
  const text = await api.text(`${base(id)}/kubeconfig`);
  const res = await bridge.installKubeconfig(clusterName, text);
  if (!res.ok) return null;
  return `Added context ${res.context} to ${res.file}. Try: kubectl --context ${res.context} get nodes`;
}

export const kubeconfigFilename = (clusterName: string) =>
  `${clusterName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "cluster"}-kubeconfig.yaml`;

/** Removes a namespace a project created, and everything in it. The controller refuses any other namespace. */
export function useRemoveProjectNamespace(id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (namespace: string) => api.del(`${base(id)}/k8s/namespaces/${namespace}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["clusters", id, "k8s"] }),
  });
}

const refQuery = (ref: KubeResourceRef) =>
  `group=${encodeURIComponent(ref.group)}&version=${encodeURIComponent(ref.version)}&resource=${encodeURIComponent(ref.resource)}`;
const objectQuery = (ref: KubeResourceRef, namespace: string, name: string) =>
  `?${refQuery(ref)}&namespace=${encodeURIComponent(namespace)}&name=${encodeURIComponent(name)}`;

export const useResourceTypes = (id: number) =>
  useQuery({
    queryKey: ["clusters", id, "k8s", "types"],
    queryFn: () => api.get<{ data: KubeResourceType[] }>(`${base(id)}/k8s/types`).then((r) => r.data),
    enabled: valid(id),
    staleTime: 5 * 60_000,
  });

export const useObjects = (id: number, ref: KubeResourceRef, namespace: string) =>
  useQuery({
    queryKey: ["clusters", id, "k8s", "objects", ref, namespace],
    queryFn: () => api.get<{ data: KubeObject[] }>(`${base(id)}/k8s/objects?${refQuery(ref)}${namespace ? `&namespace=${encodeURIComponent(namespace)}` : ""}`).then((r) => r.data),
    enabled: valid(id),
    refetchInterval: REFRESH,
  });

export const useObjectYAML = (id: number, ref: KubeResourceRef, namespace: string, name: string | null) =>
  useQuery({
    queryKey: ["clusters", id, "k8s", "object", ref, namespace, name],
    queryFn: () => api.text(`${base(id)}/k8s/object${objectQuery(ref, namespace, name as string)}`),
    enabled: valid(id) && name !== null,
  });

export const useEvents = (id: number, namespace: string) =>
  useQuery({
    queryKey: ["clusters", id, "k8s", "events", namespace],
    queryFn: () => api.get<{ data: KubeEvent[] }>(`${base(id)}/k8s/events${qs(namespace)}`).then((r) => r.data),
    enabled: valid(id),
    refetchInterval: REFRESH,
  });

export type ObjectAction =
  | { kind: "delete" }
  | { kind: "restart" }
  | { kind: "scale"; replicas: number }
  | { kind: "cordon"; schedulable: boolean };

/** Delete, scale, restart or cordon one object; every list refreshes afterwards. */
export function useObjectAction(id: number, ref: KubeResourceRef) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ obj, action }: { obj: KubeObject; action: ObjectAction }) => {
      const q = objectQuery(ref, obj.namespace ?? "", obj.name);
      switch (action.kind) {
        case "delete": return withSystemConfirm((h) => api.del<void>(`${base(id)}/k8s/object${q}`, h));
        case "restart": return withSystemConfirm((h) => api.post<void>(`${base(id)}/k8s/object/restart${q}`, {}, h));
        case "scale": return withSystemConfirm((h) => api.post<void>(`${base(id)}/k8s/object/scale${q}`, { replicas: action.replicas }, h));
        case "cordon": return api.post<void>(`${base(id)}/k8s/nodes/${encodeURIComponent(obj.name)}/schedulable`, { schedulable: action.schedulable });
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["clusters", id, "k8s"] }),
  });
}

// Pods, nodes and events are not pushed over the live socket, so detail pages poll on their own short timer.
export const usePodDescription = (id: number, namespace: string, name: string) =>
  useQuery({
    queryKey: ["clusters", id, "k8s", "describe", "pod", namespace, name],
    queryFn: () => api.get<{ data: KubePodDescription }>(`${base(id)}/k8s/describe/pods/${namespace}/${name}`).then((r) => r.data),
    enabled: valid(id),
    refetchInterval: REFRESH,
  });

export const useNodeDescription = (id: number, name: string | null) =>
  useQuery({
    queryKey: ["clusters", id, "k8s", "describe", "node", name],
    queryFn: () => api.get<{ data: KubeNodeDescription }>(`${base(id)}/k8s/describe/nodes/${name}`).then((r) => r.data),
    enabled: valid(id) && name !== null,
    refetchInterval: REFRESH,
  });

export const useWorkloadDescription = (id: number, kind: string, namespace: string, name: string) =>
  useQuery({
    queryKey: ["clusters", id, "k8s", "describe", "workload", kind, namespace, name],
    queryFn: () => api.get<{ data: KubeWorkloadDescription }>(`${base(id)}/k8s/describe/workloads/${kind}/${namespace}/${name}`).then((r) => r.data),
    enabled: valid(id),
    refetchInterval: REFRESH,
  });

/** The cluster's own nodes (not Pi Controller's), for the Nodes tab. */
export const useKubeNodes = (id: number) => useObjects(id, { group: "", version: "v1", resource: "nodes" }, "");

// Usage is read from metrics-server, which refreshes about every 15 s; the page reads it as often as the other explorer data.
export const useNodeUsage = (id: number) =>
  useQuery({
    queryKey: ["clusters", id, "k8s", "usage", "nodes"],
    queryFn: () => api.get<{ data: KubeUsageResult }>(`${base(id)}/k8s/metrics/nodes`).then((r) => r.data),
    enabled: valid(id),
    refetchInterval: REFRESH,
  });

export const usePodUsage = (id: number, namespace: string) =>
  useQuery({
    queryKey: ["clusters", id, "k8s", "usage", "pods", namespace],
    queryFn: () => api.get<{ data: KubeUsageResult }>(`${base(id)}/k8s/metrics/pods${qs(namespace)}`).then((r) => r.data),
    enabled: valid(id),
    refetchInterval: REFRESH,
  });
