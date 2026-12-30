import type { KubeResourceRef, KubeResourceType } from "@/api/types";

/** Kinds shown first in the picker, in the order people reach for them. */
const COMMON = [
  "pods", "deployments", "statefulsets", "daemonsets", "replicasets", "jobs", "cronjobs",
  "services", "ingresses", "configmaps", "secrets", "persistentvolumeclaims", "persistentvolumes",
  "nodes", "namespaces", "serviceaccounts", "roles", "rolebindings", "clusterroles", "clusterrolebindings",
  "networkpolicies", "horizontalpodautoscalers", "storageclasses",
];

export const DEFAULT_KIND: KubeResourceRef = { group: "apps", version: "v1", resource: "deployments" };

export const sameKind = (a: KubeResourceRef, b: KubeResourceRef) =>
  a.group === b.group && a.version === b.version && a.resource === b.resource;

export const kindKey = (r: KubeResourceRef) => `${r.group}/${r.version}/${r.resource}`;

/** Common kinds first, then everything else (CRDs included) by group. */
export function groupKinds(types: KubeResourceType[]): { common: KubeResourceType[]; other: KubeResourceType[] } {
  const rank = new Map(COMMON.map((r, i) => [r, i]));
  // A kind served by several groups (events, ingresses) is shown once, from its first group.
  const seen = new Set<string>();
  const common: KubeResourceType[] = [];
  const other: KubeResourceType[] = [];
  for (const t of types) {
    if (rank.has(t.resource) && (t.group === "" || !COMMON.includes(t.resource) || !seen.has(t.resource))) {
      if (seen.has(t.resource)) continue;
      seen.add(t.resource);
      common.push(t);
    } else {
      other.push(t);
    }
  }
  common.sort((a, b) => rank.get(a.resource)! - rank.get(b.resource)!);
  return { common, other };
}

export const canScale = (r: KubeResourceRef) => r.group === "apps" && ["deployments", "statefulsets", "replicasets"].includes(r.resource);
export const canRestart = (r: KubeResourceRef) => r.group === "apps" && ["deployments", "statefulsets", "daemonsets"].includes(r.resource);
export const isNodes = (r: KubeResourceRef) => r.group === "" && r.resource === "nodes";
