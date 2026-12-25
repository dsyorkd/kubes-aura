import type { KubeService } from "@/api/types";

/**
 * Ports a project must not ask K3s to open on every node. K3s's own load balancer redirects traffic for a service
 * port to the service before the node's own listener sees it, on every node of the cluster, so a service on one of
 * these would cut that service off everywhere until it is removed.
 */
export const RESERVED_PORTS: Record<number, string> = {
  1433: "SQL Server",
  2379: "the cluster database (etcd) client port",
  2380: "the cluster database (etcd) peer port",
  3000: "Grafana",
  3306: "MariaDB",
  5300: "Pi-hole's DNS port",
  5353: "mDNS",
  6443: "the Kubernetes API",
  8080: "the Pi Controller page",
  8081: "the Pi-hole admin page",
  8082: "the web server of the web and database project",
  8085: "the load balancer of the web and database project",
  8472: "the cluster network (flannel)",
  9090: "the Pi Controller agent link",
  9091: "the Pi Controller agent",
  9100: "node metrics",
  9345: "joining servers to the cluster",
  10250: "the cluster's node agent (kubelet)",
  19100: "node metrics for monitoring",
  19999: "Netdata",
  31999: "Netdata on the lab's monitoring node",
  51820: "the cluster network (WireGuard)",
};

/**
 * Why a port is not fit for a service on every node, or null when it is fine. `own` lists the ports this project may
 * use even though they are on the list, because they are its own defaults (Pi-hole on 5300, Grafana on 3000).
 */
export function portProblem(port: number, what: string, own: number[] = []): string | null {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) return `${what} should be a number from 1024 to 65535: lower ports belong to the nodes' own services (SSH, DNS, web).`;
  const taken = own.includes(port) ? undefined : RESERVED_PORTS[port];
  if (taken) return `${what} ${port} is used by ${taken} on the nodes. Opening it on every node would cut that off until the project is removed: pick another.`;
  return null;
}

/**
 * A service of another project on this cluster that already opens `port`. K3s gives a host port to one service only, so
 * the second one would get no address and nothing would say why. Only LoadBalancer services take host ports, and the
 * project's own namespace is left out: its existing service is not a clash.
 */
export function portClash(port: number, what: string, services: KubeService[], ownNamespace: string): string | null {
  const other = services.find(
    (s) => s.type === "LoadBalancer" && s.namespace !== ownNamespace && s.ports.some((p) => Number(/^(\d+)/.exec(p)?.[1]) === port),
  );
  if (!other) return null;
  return `${what} ${port} is already used by the service ${other.name} in ${other.namespace} on this cluster. Two services cannot share a port on the nodes: pick another.`;
}

/** What the page knows about the other projects' services on a cluster. */
export interface ClashCheck {
  services: KubeService[];
  /** The list has not loaded yet: building waits, so a clash is never missed for being early. */
  waiting: boolean;
  /** The list could not be read: the person may go on, and is told the check did not happen. */
  unavailable: boolean;
}

export const CLASH_UNAVAILABLE = "The page couldn't check for port clashes with other projects on this cluster. You can carry on; if a service gets no address, look for another service on the same port.";

export function clashCheck(q: { data?: KubeService[]; isPending?: boolean; isError?: boolean }): ClashCheck {
  const unavailable = q.isError === true;
  return { services: q.data ?? [], waiting: q.isPending === true && !unavailable && q.data === undefined, unavailable };
}
