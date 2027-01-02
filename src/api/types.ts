// Types mirror pi-controller's JSON models (snake_case). Source of truth:
// internal/models/*.go and internal/services/auth.go in dsyorkd/pi-controller.

export type Role = "viewer" | "operator" | "admin";

export interface User {
  id: number;
  username: string;
  role: Role;
  disabled: boolean;
  last_login_at?: string;
}

export interface TokenPair {
  access_token: string;
  /** Absent when the controller keeps it in an HttpOnly cookie. */
  refresh_token?: string;
  token_type: string;
  expires_in: number; // seconds
  user: User;
}

export type NodeStatus =
  | "discovered" | "provisioning" | "ready" | "not_ready"
  | "maintenance" | "failed" | "unknown";

export interface PiNode {
  id: number;
  name: string;
  ip_address: string;
  mac_address: string;
  status: NodeStatus;
  role: "master" | "worker";
  architecture: string;
  model: string;
  serial_number: string;
  cpu_cores: number;
  memory: number; // bytes
  cluster_id?: number;
  kube_version: string;
  node_name: string;
  os_version: string;
  kernel_version: string;
  last_seen: string;
  /** What the controller found when it last probed this node's agent: healthy, upgrading, unreachable or rejected. */
  agent_state?: string;
  /** When the controller last got an answer from the agent. */
  agent_seen_at?: string;
  /** Set when this node's stored agent token could not be read (damaged row or wrong key). */
  secret_unreadable?: boolean;
  created_at: string;
  updated_at: string;
}

export type ClusterStatus =
  | "pending" | "provisioning" | "active" | "degraded" | "maintenance" | "failed";

/** Optional pod/service networking of a cluster; empty fields mean the K3s defaults. */
export interface ClusterNetwork {
  pod_cidr?: string;
  service_cidr?: string;
  cluster_dns?: string;
  /** "flannel" (default) or "none" to install your own CNI. */
  cni?: "flannel" | "none";
  flannel_backend?: "vxlan" | "host-gw" | "wireguard-native";
  tls_sans?: string[];
}

export interface PlannedNode {
  node_id: number;
  role: "master" | "worker";
}

export interface Cluster {
  id: number;
  name: string;
  description: string;
  status: ClusterStatus;
  version: string;
  master_endpoint: string;
  /** Multi-server cluster (embedded etcd): more servers can join the control plane. */
  ha?: boolean;
  /** Why the cluster is in its current status, e.g. why an install failed. */
  status_message?: string;
  network?: ClusterNetwork;
  /** Nodes chosen at creation that join once the first server runs. */
  planned_nodes?: PlannedNode[] | null;
  created_at: string;
  updated_at: string;
  nodes?: PiNode[];
}

export interface GPIODevice {
  id: number;
  name: string;
  description: string;
  pin_number: number;
  direction: "input" | "output";
  pull_mode: "none" | "up" | "down";
  value: number;
  device_type: "digital" | "analog" | "pwm" | "spi" | "i2c";
  status: "active" | "inactive" | "error";
  node_id: number;
  created_at: string;
  updated_at: string;
}

export interface SystemMetrics {
  uptime_seconds: number;
  goroutines_count: number;
  memory_alloc: number;
  memory_sys: number;
  gc_count: number;
  timestamp: number;
}

export interface ApiErrorBody {
  /** A machine-readable reason some conflicts carry, e.g. "existing_data". */
  code?: string;
  /** Set when the request is held until the person confirms it (send it again with ?confirm=true). */
  needs_confirm?: boolean;
  /** The system namespaces a held change needs confirming for. */
  namespaces?: string[];
  error?: string;
  message?: string;
}

export type AppPhase = "not_deployed" | "deploying" | "running" | "stopped" | "removing" | "failed" | "unspecified";

export interface AppEndpoint { name: string; port: number; protocol: string }

/** Build jobs on a node (GET /nodes/{id}/ci-runner). It never holds the registration token. */
export interface CIRunnerStatus {
  enabled: boolean;
  running: boolean;
  git_url?: string;
  name?: string;
  labels?: string[];
  version?: string;
  /** The name servers jobs may ask, on port 53 only; fixed when jobs were turned on. */
  name_servers?: string;
  /** Why the safety check fails now; empty when it holds. */
  guard_error?: string;
  /** What stops jobs from being turned on here, while they are off. */
  problems?: string[];
  /** Things that work but that a person should know, such as a Git server reached over plain http. */
  warnings?: string[];
}

/** An app deployed on a node by the controller (GET /nodes/{id}/apps/{app}). */
export interface AppStatus {
  app: string;
  node_id: number;
  phase: AppPhase;
  message?: string;
  image?: string;
  endpoints: AppEndpoint[];
  /** Set when the node's kernel cannot enforce app memory limits; says what would turn them on. */
  memory_limit_note?: string;
}

/** A node asking to join; an admin approves it after matching `code` with the one on the node's screen. */
export interface JoinRequest {
  id: number;
  code: string;
  name: string;
  ip_address: string;
  mac_address: string;
  architecture?: string;
  model?: string;
  cpu_cores?: number;
  memory?: number;
  /** Where the request really came from, as the controller saw it. */
  remote_addr: string;
  expires_at: string;
  created_at: string;
  /** Set when approving would take over a node that is already registered with this MAC address. */
  replaces_node?: ReplacedNode;
}

/** The registered node a join request would replace. */
export interface ReplacedNode {
  id: number;
  name: string;
  role: string;
  cluster_id?: number | null;
  /** The request offers a different agent certificate than the one pinned for the node. */
  fingerprint_changed: boolean;
  /** The request has another MAC address than the node and is matched only by its name (a new network card, or a clone). */
  by_name?: boolean;
  /** The node's current MAC address, sent when it differs from the request's. */
  mac_address?: string;
}

// ---- Inside a cluster (pi-controller docs/cluster-explorer.md) --------------

export interface KubePod {
  name: string;
  namespace: string;
  phase: string;
  /** What kubectl shows, e.g. Running or CrashLoopBackOff. */
  status: string;
  /** Ready containers, e.g. "1/2". */
  ready: string;
  restarts: number;
  node_name: string;
  pod_ip: string;
  containers: string[];
  created_at: string;
}

export interface KubeWorkload {
  kind: "Deployment" | "StatefulSet" | "DaemonSet";
  name: string;
  namespace: string;
  ready: number;
  desired: number;
  images: string[];
  created_at: string;
}

export interface KubeService {
  name: string;
  namespace: string;
  type: string;
  cluster_ip: string;
  external_ips: string[];
  ports: string[];
  created_at: string;
}

export interface KubeNamespace { name: string; status: string; created_at: string }

export interface AppliedObject { api_version: string; kind: string; name: string; namespace?: string }

export interface HelmRelease {
  name: string;
  chart: string;
  repo?: string;
  version?: string;
  namespace: string;
  status: "installing" | "deployed" | "failed" | "unknown";
  /** Why a release is failing, e.g. that its chart was not found. */
  message?: string;
  created_at: string;
}

export interface HelmInstall {
  name: string;
  chart: string;
  repo?: string;
  version?: string;
  namespace?: string;
  create_namespace?: boolean;
  values?: string;
}

export interface MetricPoint { t: number; v: number; }
/** The newest reading the controller holds for one node (GET /metrics/nodes). A value the agent could not read is left out, never zero. */
export interface LatestReading { node_id: number; t: number; cpu?: number; memory?: number; disk?: number; temp?: number }
export interface MetricSeries { latest: number; points: MetricPoint[]; }
export interface HostMetrics {
  host: string;
  node_id?: number;
  node_name?: string;
  /** Percent busy. */
  cpu?: MetricSeries;
  /** Percent used. */
  memory?: MetricSeries;
  /** Kilobits per second. */
  net_in?: MetricSeries;
  net_out?: MetricSeries;
  error?: string;
}
/** The controller's own in-memory history of one node (GET /nodes/{id}/metrics/history). Lost when the controller restarts. */
export interface NodeHistory {
  /** When the controller began collecting; nothing older exists. */
  since: string;
  interval_seconds: number;
  /** cpu, memory, disk (percent), temp (°C), load1, net_in and net_out (bytes per second). A series with no data is absent. */
  series: Partial<Record<"cpu" | "memory" | "disk" | "temp" | "load1" | "net_in" | "net_out", MetricPoint[]>>;
}
/** The fleet average of each series (GET /metrics/history): cpu and memory for everyone, disk and temp for operators. */
export type FleetUsage = Omit<NodeHistory, "series"> & {
  /** `nodes` is how many nodes each point averages, so a node joining or leaving can be told from a change in load. */
  series: Partial<Record<"cpu" | "memory" | "disk" | "temp" | "nodes", MetricPoint[]>>;
};
export interface FleetMetrics { source: string; range_seconds: number; hosts: HostMetrics[]; }
export interface MetricSources { netdata_url: string; }

export interface NetInterface {
  name: string;
  mac: string;
  mtu: number;
  up: boolean;
  addresses: string[];
  kind: "physical" | "wifi" | "vlan" | "bridge" | "bond" | "tunnel" | "virtual" | string;
  vlan_id?: number;
  parent?: string;
  speed_mbps?: number;
}
export interface NetNode {
  id: number;
  name: string;
  ip_address: string;
  status: string;
  reachable: boolean;
  gateway?: string;
  dns_servers?: string[];
  interfaces: NetInterface[];
}
export interface NetSegment { id: string; kind: "lan" | "vlan"; cidr: string; vlan_id?: number; gateway?: string; name?: string }
export interface NetDevice { id: string; kind: string; name: string; ip: string; mac?: string; model?: string; state?: string; source?: string }
export interface NetLink { from: string; to: string; interface?: string; address?: string; speed_mbps?: number; tagged?: boolean }
export interface NetworkMap { nodes: NetNode[]; segments: NetSegment[]; devices: NetDevice[]; links: NetLink[]; unifi?: { connected: boolean; site?: string; error?: string };
  /** The virtual layer. Older controllers don't send these. */
  overlays?: NetOverlay[];
  clusters?: NetCluster[];
  /** Machines that run virtual machines and containers, from the Proxmox integration. Older controllers don't send these. */
  hypervisors?: NetHypervisor[];
  proxmox?: { connected: boolean; error?: string; partial?: boolean };
}
export interface NetHostBridge { name: string; type: string; cidr?: string; gateway?: string; ports: string[]; vlan_aware?: boolean; vlan_id?: number; segment?: string }
export interface NetGuestNIC { name: string; model?: string; mac?: string; bridge?: string; vlan?: number; ip?: string; segment?: string }
export interface NetGuest {
  vmid: number; name: string; kind: "vm" | "ct"; status: string; template?: boolean; cpus?: number; memory_bytes?: number;
  node_id?: number; match?: "mac" | "ip" | "name"; nics_known: boolean; nics: NetGuestNIC[];
}
export interface NetHypervisor { id: string; kind: "proxmox"; name: string; status: string; ip?: string; node_id?: number; bridges: NetHostBridge[]; guests: NetGuest[] }
export interface ProxmoxStatus { url: string; token_id: string; has_secret: boolean; configured: boolean; pinned: boolean; fingerprint?: string; warning?: string }
export interface ProxmoxCert { fingerprint: string; subject: string; issuer: string; not_after: string; self_signed: boolean; trusted: boolean }
export interface ProxmoxTest { ok: boolean; hosts: number; summary: string; partial?: boolean; message?: string }
export interface NetOverlay { id: string; kind: "vxlan" | "ipip" | "wireguard" | "vpn"; label: string; members: { node_id: number; interface: string; address?: string }[] }
export interface NetClusterNode { node_id?: number; name: string; role?: string; pod_cidrs: string[]; ready: boolean; pods?: number }
export interface NetPolicy { namespace: string; name: string; all_pods: boolean; ingress: boolean; egress: boolean; deny_all: boolean }
export interface NetExposedService { name: string; namespace: string; type: string; cluster_ip: string; external_ips: string[]; ports: string[] }
export interface NetIngress { name: string; namespace: string; class?: string; hosts: string[]; addresses: string[]; services: string[] }
export interface NetCluster {
  id: number; name: string; status: string; cni: string; flannel_backend?: string; pod_cidr?: string; service_cidr?: string;
  reachable: boolean; error?: string; nodes: NetClusterNode[]; exposed: NetExposedService[]; service_count: number; ingresses: NetIngress[]; policy_count: number; policies?: NetPolicy[]; denies_by_default?: string[];
}
export type NetChangeKind = "policy.add_deny_ingress" | "policy.remove_deny_ingress";
export type NetChangeStatus = "staged" | "applying" | "applied" | "reverting" | "confirmed" | "reverted" | "failed";
export interface NetChange {
  id: number; cluster_id: number; kind: NetChangeKind; namespace: string; status: NetChangeStatus; summary: string; before: string; after: string;
  warnings: string[] | null; confirm_by?: string; reverted_because?: "timer" | "manual"; error?: string; applied_at?: string; resolved_at?: string; created_at: string;
}
export interface UnifiStatus { url: string; has_key: boolean; insecure_tls: boolean; configured: boolean; allow_changes: boolean; pinned?: boolean; fingerprint?: string; warning?: string }
export interface UnifiTest { ok: boolean; site: string; devices: number; networks: number }

export interface NetObject {
  id: number;
  kind: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  parent_id?: number;
  links: string[];
  config: Record<string, unknown>;
  proposed: boolean;
}
export interface SuggestOption { value: string; label: string; recommended?: boolean; reason?: string }
export interface Suggestion {
  name: string;
  config: Record<string, unknown>;
  notes?: string[];
  checks?: { ok: boolean; text: string }[];
  options?: SuggestOption[];
  fits?: { node_id: number; name: string; fits: boolean; reason: string }[];
}

/** DNS-SD for the fleet domain: nodes listed in ordinary DNS so other networks can find them. */
export interface DnsSdForward { id: string; domain: string; ip_address: string; enabled: boolean }
export interface DnsSdStatus {
  domain: string;
  serve: boolean;
  runtime: { running: boolean; listening: string[] | null; error?: string };
  forwarders: string[];
  unifi: { configured: boolean; allow_changes: boolean; forwards: DnsSdForward[]; missing: string[]; error?: string };
}

/** Which names the root may ever sign for. A root made before limits existed has none (`limited: false`). */
export interface NameLimits { limited: boolean; domains: string[]; ranges: string[] }
export interface CaInfo { exists: boolean; fingerprint?: string; name_limits?: NameLimits }
export interface CertRequest {
  id: string;
  label: string;
  names: string[] | null;
  ips: string[] | null;
  usage: "server" | "client" | "both" | "";
  state: "pending" | "approved" | "denied";
  reason?: string;
  created_at: string;
  decided_at?: string;
  decided_by?: string;
}

/** A kind of object a cluster serves (what kubectl calls a resource). */
export interface KubeResourceRef { group: string; version: string; resource: string }
export interface KubeResourceType extends KubeResourceRef { kind: string; namespaced: boolean; verbs: string[] }
export interface KubeObject { name: string; namespace?: string; labels?: Record<string, string>; created_at: string }
export interface KubeEvent { type: string; reason: string; message: string; object: string; count: number; last_seen: string; namespace: string }

export interface KubeCondition { type: string; status: string; reason?: string; message?: string }
export interface KubeContainer {
  name: string; image: string; ready: boolean; restarts: number; state: string; state_reason?: string; last_exit?: string;
  cpu_request?: string; cpu_limit?: string; memory_request?: string; memory_limit?: string; ports: string[]; init?: boolean;
}
export interface KubePodDescription extends KubePod {
  owner?: string; qos: string; labels?: Record<string, string>;
  container_details: KubeContainer[]; conditions: KubeCondition[]; events: KubeEvent[];
}
export interface KubeNodeDescription {
  name: string; ready: boolean; roles: string[]; schedulable: boolean; kubelet_version: string; os: string; arch: string;
  kernel: string; container_runtime: string; addresses: string[]; taints: string[]; labels?: Record<string, string>;
  cpu_capacity_millicores: number; cpu_requested_millicores: number; memory_capacity_bytes: number; memory_requested_bytes: number;
  pod_capacity: number; pod_count: number; conditions: KubeCondition[]; pods: KubePod[];
}
export interface KubeWorkloadDescription extends KubeWorkload {
  strategy: string; updated: number; available: number; rollout: "complete" | "progressing" | "stalled";
  selector: string; conditions: KubeCondition[]; pods: KubePod[]; events: KubeEvent[];
}

export interface KubeUsage { name: string; namespace?: string; cpu_millicores: number; memory_bytes: number }
export interface KubeUsageResult { available: boolean; items: KubeUsage[] }
