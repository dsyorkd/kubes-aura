import { ApiError } from "@/api/client";
import { confirmDialog } from "@/components/dialogs";

/** The header the controller wants before it changes anything in the cluster's own namespaces. */
export const CONFIRM_HEADER = "X-Confirm-System-Namespace";

/** Whether an error is the controller holding a change in kube-system and friends for confirmation. */
export const isSystemHold = (e: unknown): e is ApiError & { namespaces: string[] } =>
  e instanceof ApiError && e.status === 409 && e.code === "system_namespace" && (e.namespaces?.length ?? 0) > 0;

/**
 * Runs a change. When the controller holds it because it touches a system namespace, asks the person in the
 * app's own dialog and, if they agree, sends it again with the namespaces named. If they decline, nothing
 * changes and the result is undefined.
 */
export async function withSystemConfirm<T>(run: (headers?: HeadersInit) => Promise<T>): Promise<T | undefined> {
  try {
    return await run();
  } catch (e) {
    if (!isSystemHold(e)) throw e;
    const names = e.namespaces.join(", ");
    const ok = await confirmDialog({
      title: "Change the cluster itself?",
      message: `${names} ${e.namespaces.length > 1 ? "belong" : "belongs"} to Kubernetes itself. A wrong change there can take the cluster down. Make this change anyway?`,
      confirmLabel: "Make the change",
      danger: true,
    });
    return ok ? run({ [CONFIRM_HEADER]: names }) : undefined;
  }
}
