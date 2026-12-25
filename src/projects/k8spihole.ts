import type { PiNode } from "@/api/types";
import { PROJECT_LABEL, namespaceFor } from "./k8sdeploy";
import { portProblem } from "./ports";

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

/** What the page knows about port 53 on the cluster's nodes, which decides whether Pi-hole may answer there. */
export interface DnsContext {
  /** A node of this cluster that answers fleet DNS, or already has something listening on port 53. */
  taken?: PiNode;
  /** The person ticked that Pi-hole takes port 53 on every node of the cluster. */
  acknowledged?: boolean;
}

/**
 * The node of the cluster that answers the fleet's DNS, found from the addresses the controller listens on
 * ("192.168.4.12:53"). This is the only node the page can see: what listens on the other nodes it cannot tell.
 */
export function fleetDnsNode(listening: string[] | null | undefined, members: PiNode[]): PiNode | undefined {
  const hosts = (listening ?? []).filter((a) => a.endsWith(":53")).map((a) => a.slice(0, -3).replace(/^\[|\]$/g, ""));
  return members.find((n) => hosts.includes(n.ip_address));
}

export function piholeProblems(d: PiholeDeploy, dns: DnsContext = {}): string[] {
  const out: string[] = [];
  if (!/^[\x21-\x7e]{8,128}$/.test(d.password)) out.push("The Pi-hole password should be 8 to 128 printable characters without spaces.");
  if (!/^[A-Za-z0-9_+\-/]{1,64}$/.test(d.timezone)) out.push("The timezone should look like Europe/London or America/Chicago.");
  const web = portProblem(d.webPort, "The admin page port", [8081]);
  if (web) out.push(web);
  if (d.dnsPort === 53) {
    // Most phones and routers can only use a DNS server on port 53, so it is allowed, but never where it would break a node.
    if (dns.taken) out.push(`${dns.taken.name} already answers DNS on port 53 (the fleet's own DNS). K3s would open port 53 there too and one of them would stop working: use another port, or another cluster.`);
    else if (!dns.acknowledged) out.push("Port 53 is taken on every node of the cluster. Tick the box to say you checked that no node uses it.");
  } else {
    const dnsPort = portProblem(d.dnsPort, "The DNS port", [5300]);
    if (dnsPort) out.push(dnsPort);
  }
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

/**
 * The tick for port 53 says someone checked these nodes for that port. Any change to the port, even back to 53,
 * or to another cluster, takes the tick away: it has to be given again for what is about to be built.
 */
export function afterDnsPortChange(value: string): { dnsPort: string; acknowledged: boolean } {
  return { dnsPort: value, acknowledged: false };
}
