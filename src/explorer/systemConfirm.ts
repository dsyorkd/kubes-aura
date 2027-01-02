import { ApiError } from "@/api/client";
import { confirmDialog } from "@/components/dialogs";

/** The header the controller wants before it changes anything in the cluster's own namespaces. */
export const CONFIRM_HEADER = "X-Confirm-System-Namespace";

/** What the controller names a target it could not read; confirming it is sent back the same way. */
export const UNKNOWN_NAMESPACE = "unknown";

/** The only namespaces a hold may name: Kubernetes' own, and the sentinel for a target the controller could not read. */
const HOLDABLE = new Set(["kube-system", "kube-public", "kube-node-lease", UNKNOWN_NAMESPACE]);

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
    const ok = await confirmDialog({
      title: "Change the cluster itself?",
      message: unknown
        ? "The controller could not tell which namespace this change targets, so it may be one that belongs to Kubernetes itself. A wrong change there can take the cluster down. Make this change anyway?"
        : `${names} ${e.namespaces.length > 1 ? "belong" : "belongs"} to Kubernetes itself. A wrong change there can take the cluster down. Make this change anyway?`,
      confirmLabel: "Make the change",
      danger: true,
    });
    if (!ok) throw new ChangeDeclined();
    return run({ [CONFIRM_HEADER]: names });
  }
}
