import type { ClusterNetwork, PiNode } from "@/api/types";
import { cidrSize, DEFAULT_POD_CIDR, DEFAULT_SERVICE_CIDR, hostClashes, parseCidr, podNodeCapacity, type Cidr } from "./clusterNetwork";

/**
 * Where addresses live: the network the nodes sit on, the pod range and the
 * service range. A first, static look at the idea; it is also where an
 * overlap becomes visible instead of a cryptic failure later.
 */
export default function AddressMap({ network, nodes }: { network: ClusterNetwork; nodes: PiNode[] }) {
  const pod = parseCidr(network.pod_cidr || DEFAULT_POD_CIDR);
  const svc = parseCidr(network.service_cidr || DEFAULT_SERVICE_CIDR);
  const clashes = hostClashes(network, nodes);
  const lan = [...new Set(nodes.map((n) => n.ip_address.split(".").slice(0, 3).join(".") + ".0/24"))];

  const row = (label: string, color: string, detail: string, text: string) => (
    <li className="flex items-start gap-3 text-sm">
      <span className={`mt-1 h-3 w-3 shrink-0 rounded-sm ${color}`} />
      <span>
        <span className="font-medium">{label}</span>{" "}
        <span className="font-mono text-slate-300">{text}</span>
        <span className="block text-xs text-slate-500">{detail}</span>
      </span>
    </li>
  );
  const ok = (c: Cidr | string): c is Cidr => typeof c !== "string";

  return (
    <ul className="space-y-3" aria-label="Address map">
      {row("Your nodes", "bg-sky-400", "The network the nodes are plugged into. Kubernetes keeps its own ranges separate from it.",
        lan.length ? lan.join(", ") : "none chosen yet")}
      {ok(pod) && row("Pods", clashes.length ? "bg-red-400" : "bg-emerald-400",
        `Every pod gets an address here; each node takes a slice of 256. Room for about ${podNodeCapacity(pod)} nodes and ${cidrSize(pod).toLocaleString()} addresses.`, pod.text)}
      {ok(svc) && row("Services", "bg-violet-400",
        `Stable virtual addresses for services (ClusterIP). Not reachable from outside the cluster. ${cidrSize(svc).toLocaleString()} addresses.`, svc.text)}
    </ul>
  );
}
