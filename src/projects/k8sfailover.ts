import type { KubePod, KubeService, PiNode } from "@/api/types";
import { PROJECT_LABEL, namespaceFor } from "./k8sdeploy";
import { portProblem } from "./ports";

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
  const port = portProblem(d.port, "The port");
  if (port) out.push(port);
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
              // Listens on 8080, not 80, so it needs no privilege: it runs as nobody with every capability dropped.
              env: [{ name: "WHOAMI_PORT_NUMBER", value: "8080" }],
              ports: [{ containerPort: 8080 }],
              securityContext: { runAsNonRoot: true, runAsUser: 65534, allowPrivilegeEscalation: false, capabilities: { drop: ["ALL"] }, readOnlyRootFilesystem: true },
              readinessProbe: { httpGet: { path: "/health", port: 8080 }, periodSeconds: 3 },
              resources: { requests: { cpu: "5m", memory: "8Mi" }, limits: { memory: "32Mi" } },
            }],
          },
        },
      },
    },
    {
      apiVersion: "v1", kind: "Service", metadata: { name: "whoami", namespace: ns, labels },
      spec: { type: "LoadBalancer", selector: { app: "whoami" }, ports: [{ name: "web", port: d.port, targetPort: 8080 }] },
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

/** The worker to unplug: a worker that is ready now and is not the node whose address the page link uses, or undefined. */
export function workerToUnplug(members: PiNode[], linkNode?: PiNode): PiNode | undefined {
  return members.find((n) => n.role === "worker" && n.status === "ready" && n.id !== linkNode?.id);
}

/** The server node whose address the link uses: the first ready one, so unplugging a worker never takes the link away. */
export function linkNodeOf(members: PiNode[]): PiNode | undefined {
  return members.find((n) => n.role === "master" && n.status === "ready") ?? members.find((n) => n.role === "master");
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

/** The page's address through a server node (never a worker, which is the one that gets unplugged), or undefined. */
export function failoverAddress(services: KubeService[], linkNode?: PiNode): string | undefined {
  const port = /^(\d+)/.exec(services.find((s) => s.name === "whoami")?.ports[0] ?? "")?.[1];
  return port && linkNode ? `http://${linkNode.ip_address}:${port}/` : undefined;
}
