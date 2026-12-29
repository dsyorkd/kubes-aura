// The node system inventory the controller returns from GET /nodes/:id/system.
// The agent leaves out fields that are empty, so every list is optional.
export interface BlockDevice {
  name: string; path?: string; type?: string; size_bytes?: number; model?: string;
  fstype?: string; label?: string; mountpoint?: string; read_only?: boolean; removable?: boolean;
  children?: BlockDevice[];
}
export interface MountEntry {
  source: string; target: string; fstype: string; options?: string;
  total_bytes?: number; used_bytes?: number; avail_bytes?: number; network?: boolean;
}
export interface ServiceEntry {
  name: string; description?: string; load_state?: string; active_state?: string; sub_state?: string; enabled_state?: string;
}
/** What kind of update it is. "unknown" means the node cannot say; it is never shown as an ordinary update. */
export type UpdateKind = "security" | "other" | "unknown" | (string & {});
export interface PackageUpdate { name: string; current_version?: string; new_version?: string; security?: UpdateKind }
/** Whether the node has to restart for what was installed to take effect. "no" is only reported when the node can tell. */
export interface RestartInfo { state: "yes" | "no" | "unknown" | (string & {}); reasons?: string[]; unknown_reason?: string }
/** Whether the node has another way to start if its normal boot fails. "yes" is only reported when another bootable disk or card was seen. */
export interface BootFallbackInfo {
  state: "yes" | "no" | "unknown" | (string & {}); reason?: string; platform?: string; boot_order?: string;
  order?: string[]; started_from?: string; fallbacks?: string[];
}
export interface WatchdogInfo {
  present?: boolean; identity?: string; timeout_seconds?: number; min_seconds?: number; max_seconds?: number;
  active?: boolean; nowayout?: boolean; ours?: boolean; set_seconds?: number; other_files?: string[]; can_change?: boolean;
}
export interface SystemInventory {
  hostname?: string; os_name?: string; architecture?: string; package_manager?: string; init_system?: string;
  time?: { timezone?: string; ntp_enabled?: boolean; synchronized?: boolean; service?: string; servers?: string[] };
  dns?: { servers?: string[]; search?: string[]; resolver?: string };
  block_devices?: BlockDevice[]; mounts?: MountEntry[]; services?: ServiceEntry[]; updates?: PackageUpdate[];
  netboot?: boolean; netboot_reason?: string; warnings?: string[]; watchdog?: WatchdogInfo; restart?: RestartInfo; boot_fallback?: BootFallbackInfo;
}
export interface NodeSystemResponse { node_id: number; collected_at: string; inventory: SystemInventory }
