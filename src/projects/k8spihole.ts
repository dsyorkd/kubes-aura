import { PROJECT_LABEL, namespaceFor } from "./k8sdeploy";

/** What the Pi-hole project needs to build its manifests. */
export interface PiholeDeploy {
  project: string;
  password: string;
  timezone: string;
  /** Where the admin page is reachable on every node. */
  webPort: number;
  /**
   * Where DNS is answered on every node. Defaults to 5300 because K3s opens this port on EVERY node of the cluster:
   * port 53 would clash with any node that already answers DNS (such as the fleet's own DNS) and could stop it starting.
   */
  dnsPort: number;
  /** Kubernetes node name to pin Pi-hole to; leave out to let Kubernetes choose. */
  node?: string;
}

const DNS_LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

export function piholeProblems(d: PiholeDeploy): string[] {
  const out: string[] = [];
  if (!/^[\x21-\x7e]{8,128}$/.test(d.password)) out.push("The Pi-hole password should be 8 to 128 printable characters without spaces.");
  if (!/^[A-Za-z0-9_+\-/]{1,64}$/.test(d.timezone)) out.push("The timezone should look like Europe/London or America/Chicago.");
  if (!Number.isInteger(d.webPort) || d.webPort < 1 || d.webPort > 65535 || d.webPort === 53) out.push("The web port should be a number from 1 to 65535, and not 53 (that is DNS).");
  if (!Number.isInteger(d.dnsPort) || d.dnsPort < 1 || d.dnsPort > 65535) out.push("The DNS port should be a number from 1 to 65535.");
  if (d.dnsPort === d.webPort) out.push("The DNS port and the admin page port should be different.");
  if (d.node && !DNS_LABEL.test(d.node.toLowerCase())) out.push(`"${d.node}" is not a node name Kubernetes can use.`);
  return out;
}

/**
 * Pi-hole as one Deployment with its settings on a volume, behind a LoadBalancer Service that answers DNS on the chosen port
 * and shows the admin page on the chosen port. K3s's built-in load balancer opens those ports on every node, so any
 * node's address works as the DNS server. Only one Pi-hole fits: a second would want the same DNS port.
 */
export function piholeObjects(d: PiholeDeploy): object[] {
  const ns = namespaceFor(d.project);
  const meta = (name: string) => ({ name, namespace: ns, labels: { app: name, [PROJECT_LABEL]: d.project } });
  return [
    { apiVersion: "v1", kind: "Namespace", metadata: { name: ns, labels: { [PROJECT_LABEL]: d.project } } },
    { apiVersion: "v1", kind: "Secret", metadata: meta("pihole-admin"), type: "Opaque", stringData: { password: d.password } },
    { apiVersion: "v1", kind: "PersistentVolumeClaim", metadata: meta("pihole-data"), spec: { accessModes: ["ReadWriteOnce"], resources: { requests: { storage: "1Gi" } } } },
    {
      apiVersion: "apps/v1", kind: "Deployment", metadata: meta("pihole"),
      spec: {
        replicas: 1, strategy: { type: "Recreate" }, selector: { matchLabels: { app: "pihole" } },
        template: {
          metadata: { labels: { app: "pihole", [PROJECT_LABEL]: d.project } },
          spec: {
            ...(d.node ? { nodeSelector: { "kubernetes.io/hostname": d.node } } : {}),
            containers: [{
              name: "pihole", image: "pihole/pihole:latest@sha256:dfc42061ef48df869b8ac128ff7a5d4af021d113419ac1458995f100f870d026",
              ports: [{ containerPort: 53, protocol: "UDP" }, { containerPort: 53, protocol: "TCP" }, { containerPort: 80 }],
              env: [
                { name: "TZ", value: d.timezone },
                { name: "FTLCONF_dns_listeningMode", value: "ALL" },
                { name: "FTLCONF_webserver_api_password", valueFrom: { secretKeyRef: { name: "pihole-admin", key: "password" } } },
              ],
              volumeMounts: [{ name: "data", mountPath: "/etc/pihole" }],
              readinessProbe: { tcpSocket: { port: 80 }, initialDelaySeconds: 15, periodSeconds: 10 },
              resources: { requests: { memory: "128Mi", cpu: "100m" } },
            }],
            volumes: [{ name: "data", persistentVolumeClaim: { claimName: "pihole-data" } }],
          },
        },
      },
    },
    {
      // The web port comes first, so the first port listed is the one a person opens.
      apiVersion: "v1", kind: "Service", metadata: meta("pihole"),
      spec: {
        type: "LoadBalancer", selector: { app: "pihole" },
        ports: [
          { name: "web", port: d.webPort, targetPort: 80, protocol: "TCP" },
          { name: "dns-udp", port: d.dnsPort, targetPort: 53, protocol: "UDP" },
          { name: "dns-tcp", port: d.dnsPort, targetPort: 53, protocol: "TCP" },
        ],
      },
    },
  ];
}
