import { ApiError } from "@/api/client";
import { confirmDialog } from "@/components/dialogs";

/** The header the controller wants before it changes anything in the cluster's own namespaces. */
export const CONFIRM_HEADER = "X-Confirm-System-Namespace";

/** What the controller names a target it could not read; confirming it is sent back the same way. */
export const UNKNOWN_NAMESPACE = "unknown";

/** What the controller names an object that lives outside every namespace (a role, CRD, node, volume, webhook). */
export const CLUSTER_WIDE = "cluster-wide";

/** The only names a hold may carry: Kubernetes' own namespaces, and the sentinels for unreadable and cluster-wide targets. */
const HOLDABLE = new Set(["kube-system", "kube-public", "kube-node-lease", UNKNOWN_NAMESPACE, CLUSTER_WIDE]);

/**
 * Whether an error is the controller holding a change in kube-system and friends for confirmation. The namespace
 * list comes from a response body, so it must be a non-empty array of those known names before it is trusted or
 * sent back in a header.
 */
export const isSystemHold = (e: unknown): e is ApiError & { namespaces: string[] } =>
  e instanceof ApiError &&
  e.status === 409 &&
  e.code === "system_namespace" &&
  Array.isArray(e.namespaces) &&
  e.namespaces.length > 0 &&
  e.namespaces.every((n) => typeof n === "string" && HOLDABLE.has(n));

/** Thrown when the person says no to a held change. Nothing was changed, and it is not a failure to show. */
export class ChangeDeclined extends Error {
  constructor() {
    super("Change cancelled");
    this.name = "ChangeDeclined";
  }
}

/**
 * Runs a change. When the controller holds it because it touches a system namespace, asks the person in the
 * app's own dialog and, if they agree, sends it again with the namespaces named. If they decline, nothing
 * changes and it throws ChangeDeclined, so a mutation never counts as done (no "Saved", no refresh).
 */
export async function withSystemConfirm<T>(run: (headers?: HeadersInit) => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    if (!isSystemHold(e)) throw e;
    const names = e.namespaces.join(", ");
    const unknown = e.namespaces.includes(UNKNOWN_NAMESPACE);
    const wide = e.namespaces.includes(CLUSTER_WIDE);
    const own = e.namespaces.filter((n) => n !== CLUSTER_WIDE && n !== UNKNOWN_NAMESPACE);
    const parts: string[] = [];
    if (own.length > 0) parts.push(`${own.join(", ")} ${own.length > 1 ? "belong" : "belongs"} to Kubernetes itself.`);
    if (wide) parts.push("This change touches an object that applies to the whole cluster (a role, custom resource definition, node, volume, storage class or webhook).");
    if (unknown) parts.push("The controller could not tell which namespace this change targets, so it may be one that belongs to Kubernetes itself.");
    const ok = await confirmDialog({
      title: "Change the cluster itself?",
      message: `${parts.join(" ")} A wrong change there can take the cluster down or open it up. Make this change anyway?`,
      confirmLabel: "Make the change",
      danger: true,
    });
    if (!ok) throw new ChangeDeclined();
    return run({ [CONFIRM_HEADER]: names });
  }
}
