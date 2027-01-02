import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { api } from "./client";
import { live, pollInterval, watchNetwork } from "./live";
import type { NodeSystemResponse } from "@/nodes/system/types";
import type { LatestReading, AppStatus, CIRunnerStatus, Cluster, ClusterNetwork, FleetMetrics, GPIODevice, NodeHistory, FleetUsage, JoinRequest, MetricSources, NetworkMap, PiNode, PlannedNode, SystemMetrics } from "./types";

/** Route params can be NaN/0; don't fire requests for those. */
export const valid = (id: number) => Number.isInteger(id) && id > 0;


export const useNodes = () =>
  useQuery({
    queryKey: ["nodes"],
    queryFn: () => api.get<{ nodes: PiNode[]; total: number }>("/nodes?limit=200"),
    refetchInterval: pollInterval,
  });

export const useNode = (id: number) =>
  useQuery({ queryKey: ["nodes", id], queryFn: () => api.get<PiNode>(`/nodes/${id}`), enabled: valid(id), refetchInterval: pollInterval });

export const useNodeGPIO = (id: number) =>
  useQuery({
    queryKey: ["nodes", id, "gpio"],
    queryFn: () => api.get<{ devices: GPIODevice[] }>(`/nodes/${id}/gpio`),
    enabled: valid(id),
    refetchInterval: pollInterval,
  });

/** A node's disks, services, updates and settings, read live from its agent (operators only). */
export const useNodeSystem = (id: number) =>
  useQuery({
    queryKey: ["nodes", id, "system"],
    queryFn: () => api.get<NodeSystemResponse>(`/nodes/${id}/system`),
    enabled: valid(id),
    refetchInterval: 60_000,
    retry: false,
  });

export interface DiskHealthRow {
  device: string; model?: string; protocol?: string; verdict: "ok" | "warning" | "failing" | "asleep" | "unknown";
  temperature_c?: number; power_on_hours?: number; percent_used?: number; notes?: string[];
  self_test_supported?: boolean; self_test_running?: boolean; self_test_percent_left?: number; last_self_test?: string; last_self_test_failed?: boolean;
}
export interface DiskHealthResponse { disks?: DiskHealthRow[]; smartctl_installed: boolean; message?: string; age_seconds?: number }

/**
 * What each disk's own SMART data says. The node keeps a reading for ten minutes and says how old it is, so
 * opening the page, focusing the window and polling cost nothing; Refresh asks for a new one (at most once a
 * minute on the node's side).
 */
export interface FirewallRule { text: string; action: string; port?: string; protocol?: string; source?: string; direction?: string; family?: string; zone?: string }
export interface ListeningPort { protocol: string; address: string; port: number; process?: string }
export interface FirewallFamily { family: "ipv4" | "ipv6"; state: "protected" | "open" | "unknown" | "not_loaded"; default_incoming?: string; detail?: string; layers?: string[] }
export interface ExposedPort { protocol: string; port: string; target: string; source?: string; bind?: string; via?: string; family?: string }
export interface FirewallResponse {
  backend: string; active: boolean; installed?: string[]; default_incoming?: string; default_outgoing?: string
  verdict?: "protected" | "partly" | "open" | "unknown"; families?: FirewallFamily[]; exposed?: ExposedPort[]; hidden_rules?: number
  rules?: FirewallRule[]; raw?: string[]; listening?: ListeningPort[]; warnings?: string[]; truncated?: boolean
}

/** The node's firewall and what is listening on it (admins only). Read only. */
export const useFirewall = (nodeId: number) =>
  useQuery({
    queryKey: ["nodes", nodeId, "system", "firewall"],
    queryFn: () => api.get<FirewallResponse>(`/nodes/${nodeId}/system/firewall`),
    enabled: valid(nodeId),
    refetchOnWindowFocus: false,
    retry: false,
  });

/** Fields that are false or empty are left out of the answer, so every one is optional. */
export interface SSHSetting { name: string; value?: string; source?: string; note?: string }
export interface SSHKey { type: string; fingerprint: string; comment?: string; restrictions?: string; file?: string; line?: number }
export interface SSHUser {
  name: string; uid?: number; home?: string; can_login?: boolean; sudo?: boolean; allowed?: boolean; keys?: SSHKey[]
  password_auth?: string; pubkey_auth?: string; root_login?: string; warnings?: string[]
  /** sshd said what it does for this account; without it the row is "could not tell". */
  answered?: boolean; address_dependent?: boolean
}
export interface SSHResponse {
  installed?: boolean; version?: string; service?: string; service_state?: string; socket_activated?: boolean; ports?: number[]; listen_addresses?: string[]
  settings?: SSHSetting[]; config_files?: string[]; dropins_read?: boolean; dropin_dir?: string; config_valid?: boolean; config_error?: string
  match_blocks?: boolean; users?: SSHUser[]; host_keys?: { type: string; fingerprint: string; path?: string }[]; sessions?: number
  selinux?: string; warnings?: string[]; truncated?: boolean; settings_known?: boolean
  /** Keys or certificates may also come from these, so the listed keys are not everything. */
  other_login_sources?: string[]
}

/** How the node's sshd is set up and who can log in (admins only). Read only. */
export const useSSH = (nodeId: number) =>
  useQuery({
    queryKey: ["nodes", nodeId, "system", "ssh"],
    queryFn: () => api.get<SSHResponse>(`/nodes/${nodeId}/system/ssh`),
    enabled: valid(nodeId),
    refetchOnWindowFocus: false,
    retry: false,
  });

export interface SecurityAutoUpdates { tool?: string; installed?: boolean; enabled?: boolean; known?: boolean; detail?: string; installs?: "security" | "all" | "listed" | "unknown"; origins?: string[] }
export interface SecurityJail { name: string; currently_banned?: number; total_banned?: number; currently_failed?: number; banned_ips?: string[]; banned_truncated?: boolean; ban_seconds?: number; find_seconds?: number; max_retry?: number; settings_known?: boolean; settings_ours?: string[] }
export interface SecurityFail2ban { installed?: boolean; active?: boolean; known?: boolean; jails?: SecurityJail[]; other_tool?: string; detail?: string }
export interface SecurityMAC { system?: string; mode?: string; profiles_enforce?: number; profiles_complain?: number; known?: boolean; detail?: string }
export interface SecurityFailedLogin { user: string; source: string; count?: number; last?: string }
export interface SecurityLogins { known?: boolean; total?: number; window?: string; top?: SecurityFailedLogin[]; detail?: string }
export interface SecuritySudoRule { who: string; run_as?: string; commands?: string; nopasswd?: boolean; all_commands?: boolean; file?: string; line?: number }
export interface SecurityAccount { name: string; uid?: number; shell?: string; state?: string; can_login?: boolean; sudo?: boolean; never_expires?: boolean; note?: string; limited_sudo?: boolean }
export interface SecurityResponse {
  auto_updates?: SecurityAutoUpdates; fail2ban?: SecurityFail2ban; mac?: SecurityMAC; logins?: SecurityLogins
  sudo_rules?: SecuritySudoRule[]; sudo_known?: boolean; sudo_detail?: string; accounts?: SecurityAccount[]; accounts_known?: boolean
  warnings?: string[]; truncated?: boolean
}

/** The node's security posture (admins only). Read only: no password or hash is ever sent. */
export const useSecurity = (nodeId: number) =>
  useQuery({
    queryKey: ["nodes", nodeId, "system", "security"],
    queryFn: () => api.get<SecurityResponse>(`/nodes/${nodeId}/system/security`),
    enabled: valid(nodeId),
    refetchOnWindowFocus: false,
    retry: false,
  });

export interface SysctlKey {
  key: string; description?: string; range?: string; live?: string; saved?: string; risk?: string
  overridden_by?: string; overridden_value?: string; present?: boolean
}
export interface SysctlFile { path: string; ours?: boolean; settings?: string[] }
export interface SysctlResponse { keys?: SysctlKey[]; files?: SysctlFile[]; can_change?: boolean; problem?: string; netboot?: boolean }

/** The kernel settings the page offers, with live and saved values (admins only). */
export const useSysctl = (nodeId: number) =>
  useQuery({
    queryKey: ["nodes", nodeId, "system", "sysctl"],
    queryFn: () => api.get<SysctlResponse>(`/nodes/${nodeId}/system/sysctl`),
    enabled: valid(nodeId),
    refetchOnWindowFocus: false,
    retry: false,
  });

export interface WifiDevice { name: string; state?: string; connection?: string; ssid?: string }
export interface WifiProfile { name: string; uuid: string; ssid?: string; security?: string; autoconnect?: boolean; device?: string; active?: boolean; ours?: boolean }
export interface WifiNetwork { ssid: string; signal?: number; security?: string; channel?: string; in_use?: boolean; saved?: boolean }
export interface WifiView { supported?: boolean; unsupported?: string; radio_enabled?: boolean; devices?: WifiDevice[]; profiles?: WifiProfile[]; networks?: WifiNetwork[]; warnings?: string[]; networks_truncated?: boolean }

/** The node's Wi-Fi devices, saved networks and the networks in range (admins only). It never carries a passphrase. */
export const useWifi = (nodeId: number) =>
  useQuery({
    queryKey: ["nodes", nodeId, "system", "wifi"],
    queryFn: () => api.get<WifiView>(`/nodes/${nodeId}/system/wifi`),
    enabled: valid(nodeId),
    refetchOnWindowFocus: false,
    retry: false,
  });

export interface AccountUser {
  name: string; uid?: number; gid?: number; comment?: string; home?: string; shell?: string; groups?: string[];
  password?: "set" | "locked" | "none" | "empty" | "unknown"; login?: boolean; sudo?: boolean; home_exists?: boolean; system?: boolean; disabled?: boolean; warnings?: string[];
}
export interface AccountGroup { name: string; gid?: number; members?: string[]; primary_of?: string[]; system?: boolean }
export interface AccountsResponse { known?: boolean; can_change?: boolean; sudo_group?: string; shells?: string[]; users?: AccountUser[]; groups?: AccountGroup[]; warnings?: string[]; truncated?: boolean }

/** The node's users and groups, with no password hash (admins only). */
export const useAccounts = (nodeId: number) =>
  useQuery({
    queryKey: ["nodes", nodeId, "system", "accounts"],
    queryFn: () => api.get<AccountsResponse>(`/nodes/${nodeId}/system/accounts`),
    enabled: valid(nodeId),
    refetchOnWindowFocus: false,
    retry: false,
  });

export interface JobTimer { unit: string; activates?: string; description?: string; enabled?: string; active?: string; next_unix?: number; last_unix?: number }
export interface JobCron { schedule: string; user?: string; command?: string; file?: string; line?: number; user_crontab?: boolean }
export interface JobPeriodic { folder: string; scripts?: string[] }
export interface JobsResponse { timers_known?: boolean; cron_known?: boolean; timers?: JobTimer[]; cron?: JobCron[]; periodic?: JobPeriodic[]; warnings?: string[]; truncated?: boolean; journal?: JournalInfo }

/** How much disk the journal uses and the limits set from the page. Zeros are missing in the JSON. */
export interface JournalInfo { known?: boolean; disk_bytes?: number; persistent?: boolean; ours?: boolean; max_use_mb?: number; max_age_days?: number; other_files?: string[]; can_change?: boolean }

/** What the node has scheduled: systemd timers, cron and the run-parts folders (admins only, read only). */
export const useJobs = (nodeId: number) =>
  useQuery({
    queryKey: ["nodes", nodeId, "system", "jobs"],
    queryFn: () => api.get<JobsResponse>(`/nodes/${nodeId}/system/jobs`),
    enabled: valid(nodeId),
    refetchOnWindowFocus: false,
    retry: false,
  });

export interface LogFilter { unit?: string; priority?: number; since?: string; boot?: string; kernel?: boolean; text?: string; lines?: number }
export interface LogEntry { time_ms: number; priority: number; source: string; message: string }
export interface LogsResponse { entries: LogEntry[]; truncated: boolean; scanned: number }

/** The journal through the filters given (admins only, read only). It is read when asked, not on a timer. */
export const useLogs = (nodeId: number, f: LogFilter | null) =>
  useQuery({
    queryKey: ["nodes", nodeId, "system", "logs", f],
    queryFn: () => {
      const p = new URLSearchParams();
      if (f?.unit) p.set("unit", f.unit);
      if (f?.priority !== undefined) p.set("priority", String(f.priority));
      if (f?.since) p.set("since", f.since);
      if (f?.boot) p.set("boot", f.boot);
      if (f?.kernel) p.set("kernel", "true");
      if (f?.text) p.set("text", f.text);
      if (f?.lines) p.set("lines", String(f.lines));
      return api.get<LogsResponse>(`/nodes/${nodeId}/system/logs?${p.toString()}`);
    },
    enabled: valid(nodeId) && f !== null,
    refetchOnWindowFocus: false,
    retry: false,
  });

export const useDiskHealth = (nodeId: number) =>
  useQuery({
    queryKey: ["nodes", nodeId, "system", "disk-health"],
    queryFn: () => api.get<DiskHealthResponse>(`/nodes/${nodeId}/system/disks/health`),
    enabled: valid(nodeId),
    refetchInterval: 5 * 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });

export function useRefreshDiskHealth(nodeId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.get<DiskHealthResponse>(`/nodes/${nodeId}/system/disks/health?refresh=1`),
    onSuccess: (data) => qc.setQueryData(["nodes", nodeId, "system", "disk-health"], data),
  });
}

export type ServiceActionName = "start" | "stop" | "restart" | "enable" | "disable";

/** Change a service on a node (admins only; the controller records every attempt). */
export function useServiceAction(nodeId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ unit, action }: { unit: string; action: ServiceActionName }) =>
      api.post(`/nodes/${nodeId}/system/services/${encodeURIComponent(unit)}/${action}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["nodes", nodeId, "system"] }),
  });
}

export const useServiceLogs = (nodeId: number, unit: string | null) =>
  useQuery({
    queryKey: ["nodes", nodeId, "system", "logs", unit],
    queryFn: () => api.get<{ lines: string[] }>(`/nodes/${nodeId}/system/services/${encodeURIComponent(unit ?? "")}/logs?lines=200`),
    enabled: valid(nodeId) && !!unit,
    retry: false,
  });

export interface PackageJob {
  job_id: string; action: string; packages: string[]; state: "running" | "succeeded" | "failed" | "interrupted" | "unknown" | (string & {});
  exit_code: number; error?: string; lines: string[]; next_line: number;
}

/** Start install, remove, refresh or upgrade_all with the node's own package manager (admins only). */
export function useStartPackageJob(nodeId: number) {
  return useMutation({
    mutationFn: (req: { action: "refresh" | "install" | "remove" | "upgrade_all"; packages?: string[]; allow_netboot?: boolean }) =>
      api.post<{ job_id: string }>(`/nodes/${nodeId}/system/packages/jobs`, req),
  });
}

export interface PackagePreview {
  simulated: boolean;
  removals: { name: string; version?: string; kept_reason?: string }[];
  output: string[];
  refused?: string;
}

/** Asks the node's package manager what a change would do, without doing it (admins only). */
export function usePreviewPackages(nodeId: number) {
  return useMutation({
    mutationFn: (req: { action: "install" | "remove" | "upgrade_all"; packages?: string[] }) =>
      api.post<PackagePreview>(`/nodes/${nodeId}/system/packages/preview`, req),
  });
}

export interface PackageVersion {
  name: string; installed_version: string; candidate_version?: string;
  /** Where the installed version could be had again: saved (a copy is kept), cache, repo or none. */
  old_source: "saved" | "cache" | "repo" | "none" | (string & {});
  kernel_or_firmware?: boolean; migrates_data?: boolean; protected_reason?: string;
  /** security, other or unknown: what kind of update is waiting. */
  security?: string;
}
export interface PackageVersions {
  package_manager: string; restore_supported?: boolean; unsupported_reason?: string; packages: PackageVersion[]; truncated?: boolean;
}

/** Installed and available versions of the packages with an upgrade waiting (admins only). */
export const usePackageVersions = (nodeId: number) =>
  useQuery({
    queryKey: ["nodes", nodeId, "system", "package-versions"],
    queryFn: () => api.get<PackageVersions>(`/nodes/${nodeId}/system/packages/versions`),
    enabled: valid(nodeId),
    retry: false,
  });

export interface RestoreEntry {
  name: string; old_version: string; new_version?: string; saved?: boolean; source?: "file" | "repo" | (string & {}); not_saved_reason?: string; bytes?: number;
}
export interface RestorePoint {
  ref: string; package_manager: string; supported?: boolean; unsupported_reason?: string; entries: RestoreEntry[]; bytes?: number; created_at?: string;
  /** Held by a rollout: it is not deleted when newer ones are saved. */
  pinned?: boolean;
  /** Who holds it, such as "rollout:12". */
  pinned_by?: string;
}
export interface RestoreSave { state: "running" | "succeeded" | "failed" | (string & {}); error?: string; started_at: string; finished_at?: string; point?: RestorePoint }
export interface RestorePoints { package_manager: string; supported?: boolean; unsupported_reason?: string; points: RestorePoint[]; save?: RestoreSave }

/** The restore points kept on the node, and how the latest save is going (polled while one runs). */
export const useRestorePoints = (nodeId: number) =>
  useQuery({
    queryKey: ["nodes", nodeId, "system", "restore-points"],
    queryFn: () => api.get<RestorePoints>(`/nodes/${nodeId}/system/packages/restore-points`),
    enabled: valid(nodeId),
    refetchInterval: (q) => (q.state.data?.save?.state === "running" ? 3_000 : false),
    retry: false,
  });

/** Starts saving a restore point (none named: every package with an upgrade waiting). It runs on its own. */
export function useSaveRestorePoint(nodeId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (packages?: string[]) => api.post<{ state: string }>(`/nodes/${nodeId}/system/packages/restore-points`, packages ? { packages } : {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["nodes", nodeId, "system", "restore-points"] }),
  });
}

/** Lets a held restore point be pruned again, or removes it. A held one that may still be needed answers 409 with `needsConfirm`;
 *  send it again with `confirm: true` once the person agrees. */
export function useChangeRestorePoint(nodeId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (req: { ref: string; action: "unpin" | "delete"; confirm?: boolean }) => {
      const q = req.confirm ? "?confirm=true" : "";
      const base = `/nodes/${nodeId}/system/packages/restore-points/${encodeURIComponent(req.ref)}`;
      return req.action === "unpin" ? api.post<unknown>(`${base}/unpin${q}`) : api.del<unknown>(`${base}${q}`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["nodes", nodeId, "system", "restore-points"] }),
  });
}

/** What going back to a restore point would do, without doing it. */
export const usePreviewRestore = (nodeId: number) =>
  useMutation({
    mutationFn: (req: { ref: string; packages: string[] }) => api.post<PackagePreview>(`/nodes/${nodeId}/system/packages/restore/preview`, req),
  });

/** Puts packages back to the versions in a restore point; follow it with usePackageJob. */
export const useStartRestore = (nodeId: number) =>
  useMutation({
    mutationFn: (req: { ref: string; packages: string[] }) => api.post<{ job_id: string }>(`/nodes/${nodeId}/system/packages/restore`, req),
  });

export interface SystemChangeRequest {
  kind: "hostname" | "timezone" | "ntp" | "dns" | "network" | "mount" | "firewall" | "ssh" | "security" | "sysctl" | "wifi" | "account" | "hosts" | "swap" | "locale" | "module" | "certificate" | "mac" | "firmware" | "cpu" | "journald" | "route" | "smart" | "watchdog" | "file";
  hostname?: string; timezone?: string; ntp_servers?: string[]; dns_servers?: string[]; dns_search?: string[]; allow_netboot?: boolean;
  interface?: string; ipv4_method?: "dhcp" | "static"; ipv4_address?: string; ipv4_gateway?: string; allow_path?: boolean;
  storage_action?: "mount" | "unmount"; device?: string; mountpoint?: string; persist?: boolean; read_only?: boolean; allow_shared?: boolean;
  firewall_action?: "allow" | "deny" | "remove" | "enable" | "disable"; firewall_port?: string; firewall_protocol?: "tcp" | "udp"; firewall_source?: string; firewall_backend?: string;
  ssh_action?: "set" | "close_old_ports" | "add_key" | "remove_key"; ssh_password_auth?: "yes" | "no"; ssh_root_login?: "no" | "prohibit-password"; ssh_port?: string;
  ssh_user?: string; ssh_key?: string; ssh_fingerprint?: string;
  security_action?: "auto_updates" | "fail2ban_ban" | "fail2ban_unban" | "fail2ban_set" | "fail2ban_reset"; jail_setting?: "bantime" | "findtime" | "maxretry"; jail_value?: string; security_enabled?: "yes" | "no"; security_jail?: string; security_ip?: string;
  sysctl_action?: "set" | "remove"; sysctl_key?: string; sysctl_value?: string; ack_risk?: boolean;
  wifi_action?: "connect" | "use_saved"; wifi_ssid?: string; wifi_passphrase?: string; wifi_security?: "open" | "wpa-psk" | "sae"; wifi_hidden?: boolean; wifi_profile?: string;
  account_action?: "create_user" | "delete_user" | "disable_user" | "enable_user" | "set_shell" | "add_to_group" | "remove_from_group" | "set_sudo" | "create_group" | "delete_group";
  swap_action?: "create_file" | "remove_file"; swap_mb?: number;
  locale_action?: "set_locale" | "set_keymap"; locale_name?: string;
  module_action?: "load" | "unload" | "persist" | "unpersist"; module_name?: string;
  mac_action?: "aa_complain" | "aa_enforce" | "se_enforce" | "se_permissive" | "se_bool_on" | "se_bool_off"; mac_name?: string;
  cpu_action?: "set_governor"; cpu_governor?: string;
  watchdog_action?: "set" | "remove"; watchdog_seconds?: number;
  smart_action?: "start_short" | "start_long" | "abort"; smart_dev?: string;
  route_action?: "mtu_set" | "route_add" | "route_del"; route_dev?: string; route_mtu?: number; route_dest?: string; route_via?: string; route_metric?: number;
  journald_action?: "set_limits" | "clear_limits"; journald_max_use_mb?: number; journald_max_age_days?: number;
  firmware_action?: "set_channel" | "stage" | "cancel"; firmware_channel?: "default" | "latest";
  cert_action?: "add" | "remove"; cert_pem?: string; cert_fingerprint?: string;
  account_name?: string; account_group?: string; account_shell?: string; account_comment?: string; account_groups?: string[]; account_sudo?: "yes" | "no";
  hosts_action?: "add" | "remove"; hosts_ip?: string; hosts_names?: string[];
  file_action?: "write"; file_path?: string; file_content?: string; file_base_sha256?: string;
}
export interface SystemChangePlan { summary: string; before: string; after: string; steps: string[]; warnings: string[]; refused?: string; in_fstab?: boolean; shared_kind?: string; kept_open?: string[]; needs_ack?: boolean }
export interface SystemChangeResult { change_id: string; kind: string; summary: string; state: string; detail?: string; deadline?: string; can_retry_rollback?: boolean }

/** Asks the node what a change to its name, time or DNS would do, without doing it (admins only). */
export function usePlanSystemChange(nodeId: number) {
  return useMutation({ mutationFn: (req: SystemChangeRequest) => api.post<SystemChangePlan>(`/nodes/${nodeId}/system/changes/plan`, req) });
}

/**
 * Applies a change. The node rolls it back by itself unless it is checked and confirmed, which the
 * controller does once it has read the node again with the new settings in effect.
 */
export function useApplySystemChange(nodeId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (req: SystemChangeRequest) => api.post<SystemChangeResult>(`/nodes/${nodeId}/system/changes`, req),
    onSettled: () => qc.invalidateQueries({ queryKey: ["nodes", nodeId, "system"] }),
  });
}

/** Runs a stuck change's roll back again (admins only), once whatever stopped it has been put right. */
export function useRetryRollback(nodeId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (changeId: string) => api.post<SystemChangeResult>(`/nodes/${nodeId}/system/changes/${encodeURIComponent(changeId)}/retry-rollback`, {}),
    onSettled: () => qc.invalidateQueries({ queryKey: ["nodes", nodeId, "system"] }),
  });
}

/**
 * The newest change on the node, or null when none has been made yet. The controller answers 204 for that; a controller
 * from before that change answered 404, which still means the same.
 */
export async function fetchLatestSystemChange(nodeId: number): Promise<SystemChangeResult | null> {
  try {
    return (await api.get<SystemChangeResult | undefined>(`/nodes/${nodeId}/system/changes/latest`)) ?? null;
  } catch {
    return null;
  }
}

/** The newest change on the node, so one that is waiting, rolling back or stuck stays visible. */
export function useLatestSystemChange(nodeId: number) {
  return useQuery({
    queryKey: ["nodes", nodeId, "system", "latest-change"],
    queryFn: () => fetchLatestSystemChange(nodeId),
    enabled: valid(nodeId),
    refetchInterval: (q) => (["pending_confirm", "reverting", "applying"].includes(q.state.data?.state ?? "") ? 5_000 : 60_000),
    retry: false,
  });
}

/** Follows a package job: polls until it ends and returns the whole output so far. */
export function usePackageJob(nodeId: number, jobId: string | null) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: ["nodes", nodeId, "system", "job", jobId],
    queryFn: async () => {
      const prev = qc.getQueryData<PackageJob>(["nodes", nodeId, "system", "job", jobId]);
      const from = prev && prev.job_id === jobId ? prev.next_line : 0;
      const next = await api.get<PackageJob>(`/nodes/${nodeId}/system/packages/jobs/${encodeURIComponent(jobId ?? "")}?from=${from}`);
      return { ...next, lines: [...(from > 0 && prev ? prev.lines : []), ...next.lines] };
    },
    enabled: valid(nodeId) && !!jobId,
    refetchInterval: (q) => (q.state.data?.state === "running" || !q.state.data ? 1500 : false),
    retry: false,
  });
}

export const useClusters = () =>
  useQuery({
    queryKey: ["clusters"],
    queryFn: () => api.get<{ clusters: Cluster[]; total: number }>("/clusters?limit=200"),
    refetchInterval: pollInterval,
  });

/** `live` false stops the query, for a page that has just deleted the cluster and is about to leave. */
export const clusterQuery = (id: number, live = true) => ({
  queryKey: ["clusters", id] as const,
  queryFn: () => api.get<Cluster>(`/clusters/${id}`),
  enabled: valid(id) && live,
  refetchInterval: pollInterval,
});
export const useCluster = (id: number, live = true) => useQuery(clusterQuery(id, live));

export const useClusterNodes = (id: number, live = true) =>
  useQuery({
    queryKey: ["clusters", id, "nodes"],
    queryFn: () => api.get<{ nodes: PiNode[] }>(`/clusters/${id}/nodes`),
    enabled: valid(id) && live,
    refetchInterval: pollInterval,
  });

export const useMetrics = () =>
  useQuery({ queryKey: ["metrics"], queryFn: () => api.get<SystemMetrics>("/system/metrics"), refetchInterval: pollInterval });

export function useWriteGPIO(nodeId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, value }: { id: number; value: number }) => api.post(`/gpio/${id}/write`, { value }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["nodes", nodeId, "gpio"] }),
  });
}

export function useDeleteNode() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.del(`/nodes/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["nodes"] }),
  });
}

// ---- Mutations -------------------------------------------------------------

/** Everything but the name is optional; see pi-controller docs/rest.md. */
export interface NewClusterBody {
  name: string;
  description?: string;
  nodes?: PlannedNode[];
  network?: ClusterNetwork;
  /** Install K3s on the first control plane node right away. */
  start?: boolean;
}

export function useCreateCluster() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: NewClusterBody) => api.post<Cluster>("/clusters", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["clusters"] }),
  });
}

export function useDeleteCluster() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.del(`/clusters/${id}`),
    onSuccess: (_data, id) => {
      // The deleted cluster's own queries are left alone, neither refetched nor removed: the page showing it is
      // still mounted for a moment, a refetch would ask for a cluster that is gone and log a 404, and removing the
      // query under a mounted page makes it fetch again. They are dropped by the cache once nothing uses them.
      const own = (key: readonly unknown[]) => key[0] === "clusters" && key[1] === id;
      qc.cancelQueries({ predicate: (q) => own(q.queryKey) });
      qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === "clusters" && !own(q.queryKey) });
      qc.invalidateQueries({ queryKey: ["nodes"] }); // member nodes become unassigned
    },
  });
}

export interface NewNode {
  name: string;
  ip_address: string;
  mac_address: string;
  role: "master" | "worker";
}

export function useCreateNode() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: NewNode) => api.post<PiNode>("/nodes", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["nodes"] }),
  });
}

function useNodeAssignment(op: "provision" | "deprovision") {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, clusterId, role }: { id: number; clusterId?: number; role?: "worker" | "master" }) =>
      api.post(`/nodes/${id}/${op}`, op === "provision" ? { cluster_id: clusterId, ...(role ? { role } : {}) } : undefined),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["nodes"] });
      qc.invalidateQueries({ queryKey: ["clusters"] });
    },
  });
}
export const useProvisionNode = () => useNodeAssignment("provision");
export const useDeprovisionNode = () => useNodeAssignment("deprovision");

export interface JoinToken {
  id: number;
  token: string;
  expires_at: string;
  /** Present when the controller can generate a one-line install command. */
  install_command?: string;
  /** Why there is no install command, or a caveat about the one returned (e.g. no TLS, localhost). */
  install_warning?: string;
  /** Files for a Raspberry Pi OS boot partition, keyed by file name (pi-join.conf, pi-join.sh). Absent on older controllers. */
  boot_files?: Record<string, string>;
}

export const useCreateJoinToken = () =>
  useMutation({
    mutationFn: (body: { description: string; ttl: string; insecure?: boolean; node_name?: string; allow_replace?: boolean }) => api.post<JoinToken>("/join-tokens", body),
  });

/** Installs a K3s server on the node and makes it the cluster's control plane (202; poll the cluster). */
export function useBootstrapCluster() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ clusterId, nodeId, ha }: { clusterId: number; nodeId: number; ha?: boolean }) =>
      api.post<Cluster>(`/clusters/${clusterId}/bootstrap`, { node_id: nodeId, ...(ha ? { ha: true } : {}) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["clusters"] });
      qc.invalidateQueries({ queryKey: ["nodes"] });
    },
  });
}

export interface NewGPIO {
  name: string;
  node_id: number;
  pin_number: number;
  direction: "input" | "output";
  pull_mode: "none" | "up" | "down";
  device_type: "digital";
}

export function useCreateGPIO(nodeId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: NewGPIO) => api.post<GPIODevice>("/gpio", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["nodes", nodeId, "gpio"] }),
  });
}

/** Fast while an app is changing, slow once it settles. */
const appPoll = (s?: AppStatus) => (s?.phase === "deploying" || s?.phase === "removing" ? 2_000 : 15_000);

/** Query options for an app's state on one node, shared so several nodes can be watched with useQueries. */
export const appStatusQuery = (nodeId: number, app: string) => ({
  queryKey: ["nodes", nodeId, "apps", app],
  queryFn: () => api.get<AppStatus>(`/nodes/${nodeId}/apps/${app}`),
  enabled: valid(nodeId),
  refetchInterval: (q: { state: { data?: AppStatus } }) => appPoll(q.state.data),
  retry: false,
});

/** Where an app stands on one node. A node that isn't reachable shows as an error, not as "not deployed". */
export const useAppStatus = (nodeId: number, app: string) => useQuery(appStatusQuery(nodeId, app));

/** Starts a deploy (202). The reply carries the settings used, including a generated password, shown only once. */
export function useDeployApp() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ nodeId, app, settings }: { nodeId: number; app: string; settings: Record<string, string> }) =>
      api.post<{ app: string; node_id: number; settings: Record<string, string> }>(`/nodes/${nodeId}/apps/${app}`, { settings }),
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ["nodes", v.nodeId, "apps", v.app] }),
  });
}

/** Build jobs on one node, read live from its agent. */
export const ciRunnerQuery = (nodeId: number) => ({
  queryKey: ["nodes", nodeId, "ci-runner"],
  queryFn: () => api.get<CIRunnerStatus>(`/nodes/${nodeId}/ci-runner`),
  enabled: valid(nodeId),
  refetchInterval: 15_000,
  retry: false,
});
export const useCIRunner = (nodeId: number) => useQuery(ciRunnerQuery(nodeId));

/** Turns build jobs on. The registration token goes to the node and comes back in no answer. */
export function useEnableCIRunner() {
  const qc = useQueryClient();
  return useMutation({
    gcTime: 0, // the variables hold the token: do not keep the finished mutation around
    mutationFn: ({ nodeId, ...body }: { nodeId: number; git_url: string; token: string; name?: string }) =>
      api.post<CIRunnerStatus>(`/nodes/${nodeId}/ci-runner`, body),
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ["nodes", v.nodeId, "ci-runner"] }),
  });
}

/** Turns build jobs off. */
export function useDisableCIRunner() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ nodeId }: { nodeId: number }) => api.del<CIRunnerStatus>(`/nodes/${nodeId}/ci-runner`),
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ["nodes", v.nodeId, "ci-runner"] }),
  });
}

/** Starts removing an app; purge also deletes its stored data. */
export function useRemoveApp() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ nodeId, app, purge }: { nodeId: number; app: string; purge?: boolean }) =>
      api.del<{ app: string }>(`/nodes/${nodeId}/apps/${app}${purge ? "?purge=true" : ""}`),
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ["nodes", v.nodeId, "apps", v.app] }),
  });
}

/** Nodes waiting for an admin to let them in. Short-lived, so poll quickly rather than rely on the socket. */
export const useJoinRequests = (enabled: boolean) =>
  useQuery({
    queryKey: ["join-requests"],
    queryFn: () => api.get<{ requests: JoinRequest[]; total: number }>("/join-requests"),
    enabled,
    refetchInterval: 3_000,
  });

/** Approve (the node is enrolled and collects its own agent token) or deny a join request. */
export function useDecideJoinRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, decision, replace }: { id: number; decision: "approve" | "deny"; replace?: boolean }) =>
      api.post<{ warning?: string }>(`/join-requests/${id}/${decision}`, replace ? { replace: true } : {}),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["join-requests"] });
      qc.invalidateQueries({ queryKey: ["nodes"] });
    },
  });
}

export const useMetricSources = () =>
  useQuery({ queryKey: ["observe", "sources"], queryFn: () => api.get<MetricSources>("/observe/sources") });

export function useSetMetricSources() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (src: MetricSources) => api.put<MetricSources>("/observe/sources", src),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["observe"] }),
  });
}

/** Live CPU, memory and network for every machine the metrics source knows. Refreshes by itself. */
export const useFleetMetrics = (seconds: number, enabled: boolean) =>
  useQuery({
    queryKey: ["observe", "metrics", seconds],
    queryFn: () => api.get<FleetMetrics>(`/observe/metrics?seconds=${seconds}`),
    enabled,
    refetchInterval: 5000,
    retry: 1,
  });

/** The controller's own history for one node. Operators only; refreshes each minute, the spacing of samples. */
export const useNodeHistory = (nodeId: number, seconds: number, enabled = true) =>
  useQuery({
    queryKey: ["nodes", nodeId, "history", seconds],
    queryFn: () => api.get<NodeHistory>(`/nodes/${nodeId}/metrics/history?seconds=${seconds}`),
    enabled: enabled && valid(nodeId),
    refetchInterval: 60_000,
    retry: 1,
  });

/** The controller's in-memory history of the fleet average (cpu, memory), for trend arrows. Refreshes each minute. */
export const useFleetUsage = (seconds: number) =>
  useQuery({
    queryKey: ["metrics", "history", seconds],
    queryFn: () => api.get<FleetUsage>(`/metrics/history?seconds=${seconds}`),
    refetchInterval: 60_000,
    retry: false,
  });

/**
 * The last reading the controller already holds for every node, in one request (not one per node). An older controller
 * has no such route, so the error is kept and the page leaves the chart out.
 */
export const useNodeReadings = () =>
  useQuery({
    queryKey: ["metrics", "nodes"],
    queryFn: () => api.get<{ nodes: LatestReading[] }>("/metrics/nodes"),
    refetchInterval: 60_000,
    retry: false,
  });

/** Discovered network: subnets/VLANs, inferred routers and which nodes sit where. */
export const useNetworkMap = () => {
  // While the socket delivers network.changed, polling is only a safety net.
  useEffect(() => watchNetwork(), []);
  return useQuery({ queryKey: ["network", "map"], queryFn: () => api.get<NetworkMap>("/network/map"), refetchInterval: () => (live.connected ? 120_000 : 30_000) });
};

export interface PowerPlan { action: "reboot" | "shutdown"; hostname: string; refused?: string; warnings: string[]; comes_back: "yes" | "no" | "unknown"; comes_back_detail: string; needs_hostname: boolean; trial?: boolean; digest: string }
export interface PowerRequest { action: "reboot" | "shutdown"; confirm_hostname?: string; acknowledge?: boolean; plan_digest?: string; trial?: boolean }
export interface PowerState { action: string; state: "waiting" | "back" | "off" | "not_back" | "still_running"; started_at: string; seconds: number; detail?: string }

/** What a reboot or shutdown would interrupt, from the node and from its cluster. Nothing is restarted (admins only). */
export function usePlanPower(nodeId: number) {
  return useMutation({ mutationFn: (action: PowerRequest["action"]) => api.post<PowerPlan>(`/nodes/${nodeId}/system/power/plan`, { action }) });
}

/** Restarts or powers off the node. The controller then watches until the node is back, or has stopped answering. */
export function useApplyPower(nodeId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (req: PowerRequest) => api.post<PowerState | Record<string, unknown>>(`/nodes/${nodeId}/system/power`, req),
    onSettled: () => qc.invalidateQueries({ queryKey: ["nodes", nodeId, "system", "power"] }),
  });
}

/** Where the latest reboot or shutdown stands; polls while the node is being waited for. */
export const usePowerState = (nodeId: number) =>
  useQuery({
    queryKey: ["nodes", nodeId, "system", "power"],
    queryFn: async () => (await api.get<{ power: PowerState | null }>(`/nodes/${nodeId}/system/power`)).power,
    enabled: valid(nodeId),
    refetchOnWindowFocus: false,
    retry: false,
    refetchInterval: (q) => (q.state.data?.state === "waiting" ? 3000 : false),
  });

/** The reboot that boots once with the staged kernel command line (admins only). Nothing is restarted by asking. */
export function usePlanTrialReboot(nodeId: number) {
  return useMutation({ mutationFn: () => api.post<PowerPlan>(`/nodes/${nodeId}/system/power/plan`, { action: "reboot", trial: true }) });
}

export interface BootSetting {
  id: string; description?: string; range?: string; running?: string; in_file?: string; risk?: string; extra_yes?: boolean; offered?: boolean; not_offered?: string
}
export interface BootLineView {
  loader?: string; unsupported?: string; running_line?: string; file_line?: string; one_time?: boolean; one_time_note?: string
  state?: "none" | "staged" | "waiting" | "worked" | "not_applied" | "changed"
  staged_line?: string; backup_line?: string; restore_help?: string; settings?: BootSetting[]; warnings?: string[]
  before?: string; after?: string; netboot?: boolean; files?: string[]
}
export interface BootLineRequest {
  action: "stage" | "set_permanent" | "make_permanent" | "discard" | "restore_backup"
  setting?: string; value?: string; remove?: boolean; ack_risk?: boolean; dry_run?: boolean
}

/** The node's kernel command line and what can be changed (admins only). */
export const useBootLine = (nodeId: number) =>
  useQuery({
    queryKey: ["nodes", nodeId, "system", "bootline"],
    queryFn: () => api.get<BootLineView>(`/nodes/${nodeId}/system/bootline`),
    enabled: valid(nodeId),
    refetchOnWindowFocus: false,
    refetchInterval: (q) => (q.state.data?.state === "waiting" && Date.now() - q.state.dataUpdatedAt < 5 * 60_000 ? 5_000 : false),
    retry: false,
  });

/** Stage, keep, discard or restore a change of the kernel command line. A dry run only says what would happen. */
export function useBootLineAction(nodeId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (req: BootLineRequest) => api.post<BootLineView>(`/nodes/${nodeId}/system/bootline`, req),
    onSettled: (_d, _e, req) => { if (!req.dry_run) qc.invalidateQueries({ queryKey: ["nodes", nodeId, "system"] }); },
  });
}

export interface FormatRequest { device: string; fstype: string; label?: string; confirm_name?: string; serial?: string; wwn?: string; plan_digest?: string }
export interface FormatPlan {
  device: string; name: string; type: string; size_bytes: number; model: string; serial: string; wwn?: string; transport?: string; removable: boolean;
  contents: string[]; refusals: string[]; fstype: string; label: string; available_fstypes: string[]; identity_note?: string; ids?: string[]; digest: string;
}
export interface FormatResult { device: string; fstype: string; label: string; uuid: string; steps: string[] }

/** Reads a disk and says what formatting it would destroy and whether it is allowed. Nothing is written (admins only). */
export function usePlanFormat(nodeId: number) {
  return useMutation({ mutationFn: (req: FormatRequest) => api.post<FormatPlan>(`/nodes/${nodeId}/system/disks/format/plan`, req) });
}

/** Erases the disk and makes a new filesystem. It cannot be undone, so the request carries the name, serial and plan digest. */
export function useApplyFormat(nodeId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (req: FormatRequest) => api.post<FormatResult>(`/nodes/${nodeId}/system/disks/format`, req),
    onSettled: () => qc.invalidateQueries({ queryKey: ["nodes", nodeId, "system"] }),
  });
}

export interface PartitionRequest {
  action: "add" | "label" | "type" | "grow" | "movebackup" | "delete"; disk: string; number?: number; gap_start_bytes?: number; size_bytes?: number; label?: string; type_id?: string;
  serial?: string; wwn?: string; plan_digest?: string; ack?: boolean;
}
export interface PartitionPlan {
  action: string; disk: string; name: string; disk_size_bytes: number; model: string; serial: string; wwn?: string; transport?: string; table?: string;
  summary: string; before: string; after: string; steps: string[]; warnings: string[]; refusals: string[]; ids: string[]; digest: string;
  identity_note?: string; start_bytes?: number; size_bytes?: number;
}
export interface PartitionResult { disk: string; action: string; summary: string; steps: string[]; saved_table: string; restored: boolean }

/** Says what a partition change would do and why it may be refused. Nothing is written (admins only). */
export function usePlanPartition(nodeId: number) {
  return useMutation({ mutationFn: (req: PartitionRequest) => api.post<PartitionPlan>(`/nodes/${nodeId}/system/disks/partition/plan`, req) });
}

/** Makes one partition change. The request carries the tick, the serial number and the digest of the plan that was read. */
/** What happens after a partition change, whether it worked or not: the node's layout is read again. */
export function partitionApplySettled(qc: QueryClient, nodeId: number): Promise<void> {
  return qc.invalidateQueries({ queryKey: ["nodes", nodeId, "system"] });
}

export function useApplyPartition(nodeId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (req: PartitionRequest) => api.post<PartitionResult>(`/nodes/${nodeId}/system/disks/partition`, req),
    onSettled: () => partitionApplySettled(qc, nodeId),
  });
}

export interface LvmRequest {
  action: "createvg" | "createlv" | "extendlv"; vg: string; lv?: string; devices?: string[]; size_bytes?: number; use_all_free?: boolean; fstype?: string; grow_fs?: boolean;
  plan_digest?: string; ack?: boolean;
}
/** What the node says an LVM or RAID change would do: the same shape for both. */
export interface StoragePlan {
  action: string; summary: string; before: string; after: string; steps: string[]; warnings: string[]; refusals: string[]; ids: string[]; digest: string; size_bytes?: number; needs_ack?: boolean;
}
export interface LvmPlan extends StoragePlan { vg: string; lv?: string }
export interface LvmResult { action: string; vg: string; lv?: string; summary: string; steps: string[]; undone: boolean }

/** Says what an LVM change would do and why it may be refused. Nothing is written (admins only). */
export function usePlanLvm(nodeId: number) {
  return useMutation({ mutationFn: (req: LvmRequest) => api.post<LvmPlan>(`/nodes/${nodeId}/system/disks/lvm/plan`, req) });
}

/** Makes one LVM change. The request carries the tick and the digest of the plan that was read. */
export function useApplyLvm(nodeId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (req: LvmRequest) => api.post<LvmResult>(`/nodes/${nodeId}/system/disks/lvm`, req),
    onSettled: () => partitionApplySettled(qc, nodeId),
  });
}

export interface RaidRequest {
  action: "create" | "addspare" | "remove" | "replace" | "saveconf" | "stop"; array: string; level?: string; devices?: string[]; device?: string; new_device?: string; plan_digest?: string; ack?: boolean;
}
export interface RaidPlan extends StoragePlan { array: string }
export interface RaidResult { action: string; array: string; summary: string; steps: string[]; undone: boolean }

/** Says what a RAID change would do and why it may be refused. Nothing is written (admins only). */
export function usePlanRaid(nodeId: number) {
  return useMutation({ mutationFn: (req: RaidRequest) => api.post<RaidPlan>(`/nodes/${nodeId}/system/disks/raid/plan`, req) });
}

/** Makes one RAID change. The request carries the tick and the digest of the plan that was read. */
export function useApplyRaid(nodeId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (req: RaidRequest) => api.post<RaidResult>(`/nodes/${nodeId}/system/disks/raid`, req),
    onSettled: () => partitionApplySettled(qc, nodeId),
  });
}

export interface SensorReading { source?: string; name?: string; kind?: "temperature" | "fan" | "voltage" | "current" | "power"; value?: number; unit?: string; high?: number; critical?: number }
export interface SensorThrottle { known?: boolean; raw?: string; now?: string[]; since_boot?: string[]; detail?: string }
export interface SensorCpu { known?: boolean; current_khz?: number; min_khz?: number; max_khz?: number; governor?: string; available_governors?: string[] }
export interface SensorSupply { name?: string; type?: string; status?: string; capacity_percent?: number; online?: boolean; online_known?: boolean }
export interface SensorsResponse { readings?: SensorReading[]; throttle?: SensorThrottle; cpu?: SensorCpu; supplies?: SensorSupply[]; warnings?: string[]; pi?: boolean; truncated?: boolean }

export interface SwapDevice { name: string; kind?: string; size_kb?: number; used_kb?: number; priority?: number; zram?: boolean; ours?: boolean }
export interface SwapSaved { spec: string; ours?: boolean }
export interface SwapResponse { memory_kb?: number; available_kb?: number; devices?: SwapDevice[]; saved?: SwapSaved[]; fs_type?: string; free_bytes?: number; netboot?: boolean; zram_config?: string; can_change?: boolean; warnings?: string[] }

export interface NodeNetInterface { name: string; mtu?: number; up?: boolean; kind?: string; addresses?: string[] }
export interface NodeRoute { dest: string; gateway?: string; interface?: string; metric?: number }
export interface NodeNetwork { interfaces?: NodeNetInterface[]; routes?: NodeRoute[]; default_gateway?: string; default_gateway_interface?: string }

/** The node's interfaces with their MTU and its IPv4 routes (admins only). */
export const useNodeNetwork = (nodeId: number) =>
  useQuery({
    queryKey: ["nodes", nodeId, "system", "network"],
    queryFn: () => api.get<NodeNetwork>(`/nodes/${nodeId}/system/network`),
    enabled: valid(nodeId),
    refetchOnWindowFocus: false,
    retry: false,
  });

/** The node's swap areas and the one swap file this page can make (admins only). */
export const useSwap = (nodeId: number) =>
  useQuery({
    queryKey: ["nodes", nodeId, "system", "swap"],
    queryFn: () => api.get<SwapResponse>(`/nodes/${nodeId}/system/swap`),
    enabled: valid(nodeId),
    refetchOnWindowFocus: false,
    retry: false,
  });

export interface HostsEntry { ip: string; names?: string[]; comment?: string; line?: number; ours?: boolean; locked?: boolean }
export interface HostsResponse { known?: boolean; can_change?: boolean; hostname?: string; entries?: HostsEntry[]; warnings?: string[]; truncated?: boolean }

/** The node's hosts file, line by line (admins only). */
export const useHosts = (nodeId: number) =>
  useQuery({
    queryKey: ["nodes", nodeId, "system", "hosts"],
    queryFn: () => api.get<HostsResponse>(`/nodes/${nodeId}/system/hosts`),
    enabled: valid(nodeId),
    refetchOnWindowFocus: false,
    retry: false,
  });

export interface ModuleInfo { name: string; size_bytes?: number; used_count?: number; used_by?: string[]; state?: string }
export interface ModulePersisted { name: string; file?: string; ours?: boolean }
export interface ModulesResponse { known?: boolean; can_change?: boolean; loaded?: ModuleInfo[]; persisted?: ModulePersisted[]; truncated?: boolean; netboot?: boolean; warnings?: string[] }

/** The node's loaded kernel modules and those listed to load at start (admins only). */
export const useModules = (nodeId: number) =>
  useQuery({
    queryKey: ["nodes", nodeId, "system", "modules"],
    queryFn: () => api.get<ModulesResponse>(`/nodes/${nodeId}/system/modules`),
    enabled: valid(nodeId),
    refetchOnWindowFocus: false,
    retry: false,
  });

export interface UsbDeviceInfo { path?: string; vendor_id?: string; product_id?: string; manufacturer?: string; product?: string; speed?: string; device_class?: string; driver?: string }
export interface PciDeviceInfo { address?: string; vendor_id?: string; device_id?: string; class_code?: string; class_name?: string; vendor_name?: string; device_name?: string; driver?: string }
export interface DevicesResponse { usb_known?: boolean; pci_known?: boolean; usb?: UsbDeviceInfo[]; pci?: PciDeviceInfo[]; truncated?: boolean; warnings?: string[] }

/** The node's USB and PCI devices, read only (admins only). */
export const useDevices = (nodeId: number) =>
  useQuery({
    queryKey: ["nodes", nodeId, "system", "devices"],
    queryFn: () => api.get<DevicesResponse>(`/nodes/${nodeId}/system/devices`),
    enabled: valid(nodeId),
    refetchOnWindowFocus: false,
    retry: false,
  });

export interface StoragePartitionInfo { path?: string; number?: number; start_bytes?: number; size_bytes?: number; type_id?: string; label?: string; fstype?: string; fs_label?: string; fs_uuid?: string; mountpoints?: string[]; used_by?: string[]; bootable?: boolean }
export interface StorageDiskInfo { path?: string; size_bytes?: number; table?: string; table_id?: string; sector_size?: number; partitions?: StoragePartitionInfo[]; free?: { start_bytes?: number; size_bytes?: number }[]; root_disk?: boolean; table_known?: boolean; note?: string }
export interface LvmPvInfo { name?: string; vg?: string; size_bytes?: number; free_bytes?: number }
export interface LvmVgInfo { name?: string; size_bytes?: number; free_bytes?: number; pv_count?: number; lv_count?: number }
export interface LvmLvInfo { name?: string; vg?: string; size_bytes?: number; kind?: string; origin?: string; pool?: string; active?: boolean; open?: boolean; mountpoints?: string[] }
export interface RaidMemberInfo { device?: string; state?: string; slot?: number }
export interface RaidArrayInfo { name?: string; level?: string; state?: string; size_bytes?: number; members?: RaidMemberInfo[]; sync_action?: string; sync_percent?: number; degraded?: boolean; mountpoints?: string[] }
export interface StorageLayout {
  disks?: StorageDiskInfo[]; sfdisk_installed?: boolean; lvm_installed?: boolean; lvm_known?: boolean; pvs?: LvmPvInfo[]; vgs?: LvmVgInfo[]; lvs?: LvmLvInfo[];
  raid_known?: boolean; mdadm_installed?: boolean; mdadm_conf?: boolean; raids?: RaidArrayInfo[]; truncated?: boolean; warnings?: string[];
}

/**
 * The node's partition tables, LVM and RAID, read only (admins only). Reading a partition table wakes a disk that has
 * spun down, so this reads only when asked (enabled) and never on a timer or when the window gets focus.
 */
export const useStorageLayout = (nodeId: number, enabled: boolean) =>
  useQuery({
    queryKey: ["nodes", nodeId, "system", "storage-layout"],
    queryFn: () => api.get<StorageLayout>(`/nodes/${nodeId}/system/storage-layout`),
    enabled: valid(nodeId) && enabled,
    refetchOnWindowFocus: false,
    refetchInterval: false,
    staleTime: Infinity,
    retry: false,
  });

export interface SeBooleanInfo { name?: string; on?: boolean }
export interface SePortLabelInfo { label?: string; protocol?: string; ports?: string }
export interface SelinuxInfo {
  present?: boolean; mode?: string; config_mode?: string; policy_type?: string; booleans_known?: boolean; booleans?: SeBooleanInfo[];
  denials_known?: boolean; denial_count?: number; recent_denials?: string[]; ports_known?: boolean; local_ports?: SePortLabelInfo[]; truncated?: boolean;
}
export interface AppArmorProfileInfo { name?: string; mode?: string }
export interface AppArmorInfo { present?: boolean; known?: boolean; profiles?: AppArmorProfileInfo[]; enforce_count?: number; complain_count?: number; other_count?: number; truncated?: boolean }
export interface AccessControlResponse { lsms?: string[]; lsm_known?: boolean; active?: string; selinux?: SelinuxInfo; apparmor?: AppArmorInfo; warnings?: string[] }

/** The node's SELinux and AppArmor state (admins only, read only). */
export const useAccessControl = (nodeId: number) =>
  useQuery({
    queryKey: ["nodes", nodeId, "system", "access-control"],
    queryFn: () => api.get<AccessControlResponse>(`/nodes/${nodeId}/system/access-control`),
    enabled: valid(nodeId),
    refetchOnWindowFocus: false,
    retry: false,
  });

export interface PiBootloaderInfo { installed?: boolean; known?: boolean; update_available?: boolean; current?: string; latest?: string; release?: string; frozen?: boolean; detail?: string; staged?: boolean; immediate_update?: boolean }
export interface FirmwareDeviceInfo { name?: string; id?: string; version?: string; vendor?: string; updatable?: boolean; update_version?: string; update_summary?: string }
export interface FirmwareResponse {
  platform?: string; model?: string; vendor?: string; bios_vendor?: string; bios_version?: string; bios_date?: string; efi?: boolean;
  pi?: PiBootloaderInfo; fwupd_installed?: boolean; fwupd_known?: boolean; devices?: FirmwareDeviceInfo[]; updates_available?: number;
  throttle_known?: boolean; under_voltage_now?: boolean; under_voltage_seen?: boolean; truncated?: boolean; warnings?: string[];
}

/** The node's firmware: BIOS or UEFI, a Pi's bootloader, and what fwupd knows (admins only, read only). */
export const useFirmware = (nodeId: number) =>
  useQuery({
    queryKey: ["nodes", nodeId, "system", "firmware"],
    queryFn: () => api.get<FirmwareResponse>(`/nodes/${nodeId}/system/firmware`),
    enabled: valid(nodeId),
    refetchOnWindowFocus: false,
    retry: false,
  });

export interface ProcessInfoRow { pid?: number; ppid?: number; user?: string; state?: string; name?: string; cmdline?: string; rss_kb?: number; cpu_ticks?: number; threads?: number }
export interface ProcessesResponse { known?: boolean; processes?: ProcessInfoRow[]; total?: number; truncated?: boolean; warnings?: string[]; read?: number; incomplete?: boolean }

/** The node's busiest processes, read only (admins only: command lines can hold private data). */
export const useProcesses = (nodeId: number) =>
  useQuery({
    queryKey: ["nodes", nodeId, "system", "processes"],
    queryFn: () => api.get<ProcessesResponse>(`/nodes/${nodeId}/system/processes`),
    enabled: valid(nodeId),
    refetchOnWindowFocus: false,
    retry: false,
  });

export interface FileEntryInfo { name?: string; kind?: string; size?: number; mode?: number; owner?: string; group?: string; mtime_unix?: number; link_target?: string; hidden?: boolean }
export interface FilesResponse { path?: string; entries?: FileEntryInfo[]; truncated?: boolean; refused?: string }
export interface FileContentResponse { path?: string; kind?: string; size?: number; mode?: number; owner?: string; group?: string; mtime_unix?: number; link_target?: string; content?: string; sha256?: string; unreadable?: string; can_edit?: boolean; edit_refusal?: string; critical?: boolean }

/** One folder on the node (admins only; read only). */
export const useNodeFiles = (nodeId: number, path: string) =>
  useQuery({
    queryKey: ["nodes", nodeId, "system", "files", path],
    queryFn: () => api.get<FilesResponse>(`/nodes/${nodeId}/system/files?path=${encodeURIComponent(path)}`),
    enabled: valid(nodeId),
    refetchOnWindowFocus: false,
    retry: false,
  });

/** One text file on the node (admins only). Not asked for until a file is chosen. */
export const useNodeFile = (nodeId: number, path: string | null) =>
  useQuery({
    queryKey: ["nodes", nodeId, "system", "file", path],
    queryFn: () => api.get<FileContentResponse>(`/nodes/${nodeId}/system/files/content?path=${encodeURIComponent(path ?? "")}`),
    enabled: valid(nodeId) && !!path,
    refetchOnWindowFocus: false,
    retry: false,
  });

export interface CertAnchorInfo { file?: string; subject?: string; issuer?: string; fingerprint?: string; not_before?: string; not_after?: string; is_ca?: boolean; ours?: boolean; expired?: boolean; problem?: string }
export interface CertificatesResponse { known?: boolean; tool?: string; anchor_dir?: string; bundle_count?: number; anchors?: CertAnchorInfo[]; truncated?: boolean; can_change?: boolean; warnings?: string[] }

/** The certificate authorities added by hand to a node's trusted list (admins only). */
export const useCertificates = (nodeId: number) =>
  useQuery({
    queryKey: ["nodes", nodeId, "system", "certificates"],
    queryFn: () => api.get<CertificatesResponse>(`/nodes/${nodeId}/system/certificates`),
    enabled: valid(nodeId),
    refetchOnWindowFocus: false,
    retry: false,
  });

export interface LocaleResponse { known?: boolean; can_change?: boolean; can_change_keymap?: boolean; lang?: string; keymap?: string; x11_layout?: string; locales?: string[]; keymaps?: string[]; truncated?: boolean; warnings?: string[] }

/** The node's language and console keyboard layout, with the choices it offers (admins only). */
export const useLocale = (nodeId: number) =>
  useQuery({
    queryKey: ["nodes", nodeId, "system", "locale"],
    queryFn: () => api.get<LocaleResponse>(`/nodes/${nodeId}/system/locale`),
    enabled: valid(nodeId),
    refetchOnWindowFocus: false,
    retry: false,
  });

/** Temperatures, fans, voltages, power and throttling, read live from the node (operators and up). Never changes anything. */
export const useSensors = (nodeId: number) =>
  useQuery({
    queryKey: ["nodes", nodeId, "system", "sensors"],
    queryFn: () => api.get<SensorsResponse>(`/nodes/${nodeId}/system/sensors`),
    enabled: valid(nodeId),
    refetchOnWindowFocus: false,
    retry: false,
  });

export interface PiConfigSetting { id: string; description?: string; file?: "on" | "off" | "conditional"; running?: "yes" | "no" | "unknown"; risk?: string; note?: string }
export interface PiConfigView {
  supported?: boolean; unsupported?: string; path?: string; settings?: PiConfigSetting[]; one_time?: boolean; one_time_note?: string
  state?: "none" | "staged" | "waiting" | "worked" | "not_applied" | "changed"
  staged_setting?: string; staged_value?: string; diff?: string[]; warnings?: string[]; backup_exists?: boolean; restore_help?: string
}
export interface PiConfigRequest {
  action: "stage" | "set_permanent" | "make_permanent" | "discard"
  setting?: string; value?: "on" | "off"; ack_risk?: boolean; dry_run?: boolean
}

/** A Raspberry Pi's config.txt hardware settings (admins only). */
export const usePiConfig = (nodeId: number) =>
  useQuery({
    queryKey: ["nodes", nodeId, "system", "piconfig"],
    queryFn: () => api.get<PiConfigView>(`/nodes/${nodeId}/system/piconfig`),
    enabled: valid(nodeId),
    refetchOnWindowFocus: false,
    refetchInterval: (q) => (q.state.data?.state === "waiting" && Date.now() - q.state.dataUpdatedAt < 5 * 60_000 ? 5_000 : false),
    retry: false,
  });

/** Stage, keep or discard a config.txt change. A dry run only says what would happen. */
export function usePiConfigAction(nodeId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (req: PiConfigRequest) => api.post<PiConfigView>(`/nodes/${nodeId}/system/piconfig`, req),
    onSettled: (_d, _e, req) => { if (!req.dry_run) qc.invalidateQueries({ queryKey: ["nodes", nodeId, "system"] }); },
  });
}
