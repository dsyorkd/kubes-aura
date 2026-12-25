import type { KubePod, PiNode } from "@/api/types";
import { PROJECT_LABEL, namespaceFor } from "./k8sdeploy";

/** What the failover lab needs to build its demo. */
export interface FailoverDeploy {
  project: string;
  /** How many copies of the demo web page to run; more than one, so one node going away leaves some. */
  replicas: number;
  /** Where the page answers on every node of the cluster. */
  port: number;
}

/** How long a copy stays on a node Kubernetes has lost sight of, in seconds: short, so the lab shows the move within a minute. */
export const FAILOVER_TOLERATION_SECONDS = 20;

export function failoverProblems(d: FailoverDeploy): string[] {
  const out: string[] = [];
  if (!Number.isInteger(d.replicas) || d.replicas < 2 || d.replicas > 12) out.push("Run between 2 and 12 copies: one copy cannot show a move.");
  if (!Number.isInteger(d.port) || d.port < 1 || d.port > 65535 || d.port === 80 || d.port === 443) out.push("The port should be a number from 1 to 65535, and not 80 or 443, which K3s keeps.");
  return out;
}

/**
 * A small web page (traefik/whoami) that answers with the name of the copy that served it, so a refresh shows which
 * copy answered. The copies are spread over the nodes, and they leave a node 20 seconds after Kubernetes loses sight
 * of it, where the default is five minutes. K3s's own load balancer opens the port on every node.
 */
export function failoverObjects(d: FailoverDeploy): object[] {
  const ns = namespaceFor(d.project);
  const labels = { app: "whoami", [PROJECT_LABEL]: d.project };
  const lost = (key: string) => ({ key, operator: "Exists", effect: "NoExecute", tolerationSeconds: FAILOVER_TOLERATION_SECONDS });
  return [
    { apiVersion: "v1", kind: "Namespace", metadata: { name: ns, labels: { [PROJECT_LABEL]: d.project } } },
    {
      apiVersion: "apps/v1", kind: "Deployment", metadata: { name: "whoami", namespace: ns, labels },
      spec: {
        replicas: d.replicas, selector: { matchLabels: { app: "whoami" } },
        template: {
          metadata: { labels },
          spec: {
            topologySpreadConstraints: [{ maxSkew: 1, topologyKey: "kubernetes.io/hostname", whenUnsatisfiable: "ScheduleAnyway", labelSelector: { matchLabels: { app: "whoami" } } }],
            tolerations: [lost("node.kubernetes.io/unreachable"), lost("node.kubernetes.io/not-ready")],
            containers: [{
              name: "whoami", image: "traefik/whoami:v1.10.3@sha256:43a68d10b9dfcfc3ffbfe4dd42100dc9aeaf29b3a5636c856337a5940f1b4f1c",
              ports: [{ containerPort: 80 }],
              readinessProbe: { httpGet: { path: "/health", port: 80 }, periodSeconds: 3 },
              resources: { requests: { cpu: "5m", memory: "8Mi" }, limits: { memory: "32Mi" } },
            }],
          },
        },
      },
    },
    {
      apiVersion: "v1", kind: "Service", metadata: { name: "whoami", namespace: ns, labels },
      spec: { type: "LoadBalancer", selector: { app: "whoami" }, ports: [{ name: "web", port: d.port, targetPort: 80 }] },
    },
  ];
}

/** One node of the cluster and the demo copies running on it. */
export interface NodeRow {
  name: string;
  address: string;
  ready: boolean;
  pods: KubePod[];
}

/** The nodes of the cluster with the copies on each, plus copies that are on no known node (still starting). */
export function placement(pods: KubePod[], nodes: PiNode[]): { rows: NodeRow[]; unplaced: KubePod[] } {
  const rows = nodes.map((n) => ({ name: n.name, address: n.ip_address, ready: n.status === "ready", pods: [] as KubePod[] }));
  const unplaced: KubePod[] = [];
  for (const p of pods) {
    const row = rows.find((r, i) => p.node_name !== "" && (p.node_name === r.name || p.node_name === nodes[i].node_name));
    if (row) row.pods.push(p);
    else unplaced.push(p);
  }
  return { rows, unplaced };
}

/** One sentence on what the lab is showing right now. */
export function failoverNote(rows: NodeRow[], unplaced: KubePod[], wanted: number): string {
  const down = rows.filter((r) => !r.ready);
  const running = rows.flatMap((r) => r.pods).filter((p) => p.status === "Running" && rows.find((r) => r.pods.includes(p))?.ready).length;
  if (rows.every((r) => r.pods.length === 0) && unplaced.length === 0) return "Waiting for the copies to start.";
  if (down.length > 0) {
    const stuck = down.reduce((n, r) => n + r.pods.length, 0);
    return `${down.map((r) => r.name).join(" and ")} ${down.length === 1 ? "is" : "are"} not ready. ${stuck > 0 ? `${stuck === 1 ? "Its copy shows" : `Its ${stuck} copies show`} there until Kubernetes gives up on it (about ${FAILOVER_TOLERATION_SECONDS} seconds), then ${stuck === 1 ? "it is" : "they are"} started on the other nodes.` : "Its copies have moved."} ${running} of ${wanted} copies are answering.`;
  }
  if (running === wanted) return `All ${wanted} copies are running, on ${rows.filter((r) => r.pods.length > 0).length} of ${rows.length} nodes.`;
  return `${running} of ${wanted} copies are running; the rest are starting.`;
}
