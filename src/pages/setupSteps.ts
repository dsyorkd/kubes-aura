import type { Cluster, PiNode } from "@/api/types";

export type StepId = "pi" | "cluster" | "kubernetes" | "led";
export type StepState = "done" | "current" | "todo";

export interface Step {
  id: StepId;
  title: string;
  state: StepState;
}

/**
 * The setup checklist is derived from what exists on the controller rather
 * than stored, so it survives a reload, works from another browser, and
 * advances by itself when a Pi joins or Kubernetes comes up.
 */
export function setupSteps(nodes: PiNode[], clusters: Cluster[], ledDone: boolean): Step[] {
  const done: Record<StepId, boolean> = {
    pi: nodes.length > 0,
    cluster: clusters.length > 0,
    kubernetes: clusters.some((c) => c.status === "active" || c.status === "degraded"),
    led: ledDone,
  };
  const titles: Record<StepId, string> = {
    pi: "Add your first Pi",
    cluster: "Name your cluster",
    kubernetes: "Start Kubernetes",
    led: "Blink an LED",
  };
  const order: StepId[] = ["pi", "cluster", "kubernetes", "led"];
  let currentFound = false;
  return order.map((id) => {
    if (done[id]) return { id, title: titles[id], state: "done" as const };
    if (!currentFound) {
      currentFound = true;
      return { id, title: titles[id], state: "current" as const };
    }
    return { id, title: titles[id], state: "todo" as const };
  });
}

/** True while there is nothing set up yet, which is when the dashboard should point at the wizard. */
export const isFreshInstall = (nodes: PiNode[], clusters: Cluster[]) => nodes.length === 0 && clusters.length === 0;

/** A cluster that can be (re)bootstrapped: it has no running server. */
export const needsServer = (c: Cluster) => c.status === "pending" || c.status === "failed";

/** Friendly one-liner for a cluster's progress while Kubernetes installs. */
export function clusterProgress(c: Cluster): string {
  switch (c.status) {
    case "pending": return "Waiting to start.";
    case "provisioning": return "Installing Kubernetes on your Pi. This usually takes a few minutes; you can leave this page.";
    case "active": return "Kubernetes is running.";
    case "degraded": return "Kubernetes is up, but something needs attention.";
    case "failed": return "The install did not finish.";
    default: return c.status;
  }
}
