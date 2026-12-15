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
  refresh_token: string;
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
  created_at: string;
  updated_at: string;
}

export type ClusterStatus =
  | "pending" | "provisioning" | "active" | "degraded" | "maintenance" | "failed";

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
  error?: string;
  message?: string;
}

export type AppPhase = "not_deployed" | "deploying" | "running" | "stopped" | "removing" | "failed" | "unspecified";

export interface AppEndpoint { name: string; port: number; protocol: string }

/** An app deployed on a node by the controller (GET /nodes/{id}/apps/{app}). */
export interface AppStatus {
  app: string;
  node_id: number;
  phase: AppPhase;
  message?: string;
  image?: string;
  endpoints: AppEndpoint[];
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
}
