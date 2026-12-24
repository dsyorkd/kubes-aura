/**
 * What the deploy page may show, from the workload list's query. Loading and failed are never treated as "nothing
 * deployed": the build form would then apply a new random password over the secret of a site that is already
 * running, and its database would keep the old one.
 */
export type DeployView = "loading" | "error" | "form" | "deployed";

export function deployView(q: { isPending: boolean; isError: boolean; data?: readonly unknown[] }): DeployView {
  if (q.isError) return "error";
  if (q.isPending || q.data === undefined) return "loading";
  return q.data.length > 0 ? "deployed" : "form";
}
