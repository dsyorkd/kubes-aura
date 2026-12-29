/** What the controller says about a cluster update. Field names follow its JSON. */

export interface UpdateStep {
  node: string;
  packages: boolean;
  k3s: boolean;
  reboot: boolean;
  package_names?: string[] | null;
  skip_kernel: boolean;
  irreversible: boolean;
  no_restore_point: boolean;
  needs_ask: string[] | null;
  no_rollback: string[] | null;
  reason: string;
}

export interface UpdateFacts {
  name: string;
  role: string;
  ready: boolean;
  netboot: boolean;
  security_updates: number;
  other_updates: number;
  unknown_updates: number;
  restart_unknown: boolean;
  reboot_required: boolean;
  serves_api: boolean;
  data_migrating: string[] | null;
  security_data_migrating: string[] | null;
  k3s_version: string;
}

export interface UpdatePlanView {
  cluster: string;
  facts: UpdateFacts[] | null;
  plan: {
    batches: { cluster: string; steps: UpdateStep[] }[] | null;
    refusals: { node: string; reason: string }[] | null;
    warnings: string[] | null;
  };
  warnings: string[] | null;
}

/** What a person chooses. The controller plans again from fresh facts when it starts. */
export interface UpdateRequest {
  cluster: string;
  scope: "security" | "all";
  target_k3s?: string;
  allow_low_quorum?: boolean;
  allow_minor_k3s?: boolean;
  auto_reboot?: boolean;
  confirmed_api_host?: boolean;
  confirmed_netboot?: Record<string, boolean>;
  confirmed_migrations?: Record<string, boolean>;
  accept_no_rollback?: Record<string, boolean>;
  auto_rollback_failing?: boolean;
}

export type RolloutStatus = "ready" | "running" | "paused" | "done" | "aborted";

export interface NodeProgress {
  step: UpdateStep;
  phase: number;
  in_flight?: string;
  err?: string;
  skipped?: boolean;
  changed?: boolean;
  rolled_back?: boolean;
  rollback_err?: string;
  rollback_active?: boolean;
  released?: boolean;
  restore?: { ref?: string; k3s_ref?: string; k3s_version?: string } | null;
}

/** The saved progress of putting a whole cluster back after a K3s update (the controller's `minor_back`). */
export interface ClusterRollbackState {
  phase: "running" | "failed" | "done" | "cancelled";
  restore: string;
  snapshot_unix: number;
  done?: string[];
  err?: string;
  moved?: boolean;
  servers?: string[];
  workers?: string[];
}

/** What a person is shown, and must confirm, before a whole cluster is put back. */
export interface ClusterRollbackPlan {
  cluster: string;
  restore: string;
  snapshot_unix: number;
  snapshot_time: string;
  age_seconds: number;
  type_to_confirm: string;
  version: string;
  servers: string[];
  workers: string[] | null;
  resuming?: boolean;
  warnings: string[];
}

export interface Rollout {
  id: string;
  status: RolloutStatus;
  cluster: string;
  nodes: NodeProgress[] | null;
  cursor: number;
  message?: string;
  settings?: { scope?: string; target_k3s?: string };
  minor_back?: ClusterRollbackState | null;
}
