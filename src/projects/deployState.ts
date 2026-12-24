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

interface Asked { isPending: boolean; isError: boolean; error?: unknown }

/**
 * Which nodes have not answered yet, and which could not be asked. A node whose status call failed is unreachable,
 * which is different from one that has not replied yet: the first needs the node back or a decision to stop waiting.
 */
export function watchState(rows: { name: string; asked: Asked[] }[]): { loading: string[]; unreachable: { name: string; message: string }[] } {
  const loading: string[] = [];
  const unreachable: { name: string; message: string }[] = [];
  for (const { name, asked } of rows) {
    const bad = asked.find((q) => q.isError);
    if (bad) unreachable.push({ name, message: bad.error instanceof Error ? bad.error.message : "no answer" });
    else if (asked.some((q) => q.isPending)) loading.push(name);
  }
  return { loading, unreachable };
}
