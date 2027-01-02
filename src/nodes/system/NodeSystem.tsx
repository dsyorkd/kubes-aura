import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import clsx from "clsx";
import { useApplyFormat, usePlanFormat, type FormatPlan, type FormatRequest, useApplyPower, usePlanPower, usePowerState, type PowerPlan, type PowerRequest, type PowerState, useApplySystemChange, useFirewall, useSSH, type SSHResponse, type SSHUser, useSecurity, type SecurityResponse, type FirewallResponse, useDiskHealth, useRefreshDiskHealth, type DiskHealthResponse, useLatestSystemChange, useRetryRollback, usePlanSystemChange, usePackageJob, usePreviewPackages, useNodeSystem, useServiceAction, useServiceLogs, useStartPackageJob, type PackagePreview, type ServiceActionName, type SystemChangePlan, type SystemChangeRequest, type SystemChangeResult } from "@/api/hooks";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthContext";
import { ApiError } from "@/api/client";
import { Button, Card, CodeBlock, DataTable, Empty, ErrorState, Loading, StatusBadge, fmtBytes, fmtTime } from "@/components/ui";
import { BootLineCard } from "./BootLine";
import { PiConfigCard } from "./PiConfig";
import { PackageRestoreCard } from "./PackageRestore";
import { SysctlCard } from "./Sysctl";
import { WifiCard } from "./Wifi";
import { SelfTestCard } from "./SelfTest";
import { RoutesCard } from "./Routes";
import { WatchdogCard } from "./Watchdog";
import { AccountsCard } from "./Accounts";
import { JobsCard } from "./Jobs";
import { LogsCard } from "./Logs";
import { FilesCard } from "./Files";
import { SwapCard } from "./Swap";
import { HostsCard } from "./Hosts";
import { LocaleCard } from "./Locale";
import { CertificatesCard } from "./Certificates";
import { AccessControlCard } from "./AccessControl";
import { DevicesCard } from "./Devices";
import { FirmwareCard } from "./Firmware";
import { StorageLayoutCard } from "./StorageLayout";
import { ModulesCard } from "./Modules";
import { ProcessesCard } from "./Processes";
import { SensorsCard } from "./Sensors";
import { Fail2banControls } from "./Fail2ban";
import type { Section } from "../tabs";
import { UnsavedScope } from "@/guard/UnsavedChanges";
import type { BlockDevice, BootFallbackInfo, PackageUpdate, RestartInfo, ServiceEntry, SystemInventory } from "./types";
import { confirmDialog } from "@/components/dialogs";

/** The node's operating system, read live from its agent. Read only for now. */
export default function NodeSystem({ nodeId, sections, section, onSection }: { nodeId: number; sections: Section[]; section: Section; onSection: (s: Section) => void }) {
  const q = useNodeSystem(nodeId);
  const { can } = useAuth();
  if (q.isLoading) return <Loading />;
  if (isAgentTooOld(q.error)) return <AgentTooOld />;
  if (q.error || !q.data) return <ErrorState error={q.error ?? new Error("No answer from the node")} />;
  const inv = q.data.inventory;
  return (
    <div className="space-y-4">
      <SystemNotices inv={inv} />
      {sections.length > 1 && (
        <nav className="flex flex-wrap gap-1 border-b border-slate-700/60" aria-label="System sections">
          {sections.map((s) => (
            <button key={s} type="button" onClick={() => onSection(s)} aria-current={s === section}
              className={clsx("px-3 py-2 text-sm", s === section ? "border-b-2 border-indigo-400 text-slate-100" : "text-slate-400 hover:text-slate-200")}>
              {s}{s === "Updates" && (inv.updates?.length ?? 0) > 0 ? ` (${inv.updates!.length})` : ""}
            </button>
          ))}
        </nav>
      )}
      <UnsavedScope className="space-y-4">
      {section === "Storage" && <><DiskHealthCard nodeId={nodeId} /><Storage inv={inv} />{can("admin") && <MountControls nodeId={nodeId} inv={inv} />}{can("admin") && <SelfTestCard nodeId={nodeId} />}{can("admin") && <FormatCard nodeId={nodeId} inv={inv} />}{can("admin") && <StorageLayoutCard nodeId={nodeId} />}</>}
      {section === "Services" && <ServicesWithActions inv={inv} nodeId={nodeId} />}
      {section === "Updates" && <><Updates inv={inv} />{can("admin") && inv.package_manager && <PackageActions nodeId={nodeId} inv={inv} />}{can("admin") && inv.package_manager && <PackageRestoreCard nodeId={nodeId} />}</>}
      {section === "Names" && can("admin") && <HostsCard nodeId={nodeId} />}
      {section === "Memory" && can("admin") && <SwapCard nodeId={nodeId} />}
      {section === "Language" && can("admin") && <LocaleCard nodeId={nodeId} />}
      {section === "Firewall" && can("admin") && <FirewallCard nodeId={nodeId} inv={inv} />}
      {section === "SSH" && can("admin") && <SSHCard nodeId={nodeId} />}
      {section === "Security" && can("admin") && <SecurityCard nodeId={nodeId} />}
      {section === "Access control" && can("admin") && <AccessControlCard nodeId={nodeId} />}
      {section === "Sensors" && can("operator") && <SensorsCard nodeId={nodeId} canChange={can("admin")} />}
      {section === "Users" && can("admin") && <AccountsCard nodeId={nodeId} />}
      {section === "Kernel" && can("admin") && <SysctlCard nodeId={nodeId} />}
      {section === "Modules" && can("admin") && <ModulesCard nodeId={nodeId} />}
      {section === "Devices" && can("admin") && <DevicesCard nodeId={nodeId} />}
      {section === "Processes" && can("admin") && <ProcessesCard nodeId={nodeId} />}
      {section === "Certificates" && can("admin") && <CertificatesCard nodeId={nodeId} />}
      {section === "Boot" && can("admin") && <><BootLineCard nodeId={nodeId} /><PiConfigCard nodeId={nodeId} /></>}
      {section === "Firmware" && can("admin") && <FirmwareCard nodeId={nodeId} />}
      {section === "Jobs" && can("admin") && <JobsCard nodeId={nodeId} />}
      {section === "Logs" && can("admin") && <LogsCard nodeId={nodeId} />}
      {section === "Files" && can("admin") && <FilesCard nodeId={nodeId} />}
      {section === "Power" && can("admin") && <><PowerCard nodeId={nodeId} fallback={inv.boot_fallback} /><WatchdogCard nodeId={nodeId} info={inv.watchdog} netboot={inv.netboot} /></>}
      {section === "Time and DNS" && <><TimeAndDns inv={inv} />{can("admin") && <SystemChanges nodeId={nodeId} inv={inv} />}{can("admin") && <RoutesCard nodeId={nodeId} />}{can("admin") && <WifiCard nodeId={nodeId} />}</>}
      </UnsavedScope>
    </div>
  );
}

type ChangeAction = "refresh" | "install" | "remove" | "upgrade_all";

/**
 * What the package manager's own dry run says a change would do, shown before it runs. Everything it would
 * remove is listed, dependants included, and a change that would remove something the node needs is refused.
 */
export function PackagePlan({ action, packages, preview, manager, busy, onRun, onCancel }: {
  action: ChangeAction; packages?: string[]; preview: PackagePreview; manager?: string; busy?: boolean; onRun: () => void; onCancel: () => void;
}) {
  const what = action === "upgrade_all" ? "upgrade everything" : `${action} ${packages?.join(", ")}`;
  return (
    <div className="mt-3 space-y-2 rounded-lg border border-slate-600 bg-slate-950/60 p-3 text-sm" role="group" aria-label="Review the change">
      <p className="font-medium text-slate-100">Review: {what}</p>
      {!preview.simulated && <p className="text-amber-300">{manager ?? "This package manager"} cannot show what this would do first. It will do what it decides.</p>}
      {preview.simulated && preview.removals.length === 0 && !preview.refused && <p className="text-slate-300">It would not remove anything.</p>}
      {preview.removals.length > 0 && (
        <div>
          <p className="text-amber-300">It would remove {preview.removals.length} package{preview.removals.length === 1 ? "" : "s"}, including anything that depends on them:</p>
          <ul className="mt-1 list-disc pl-5">
            {preview.removals.map((r) => (
              <li key={r.name} className={r.kept_reason ? "text-rose-300" : "text-slate-200"}>
                {r.name}{r.version ? ` ${r.version}` : ""}{r.kept_reason ? ` (kept installed: ${r.kept_reason})` : ""}
              </li>
            ))}
          </ul>
        </div>
      )}
      {preview.refused && <p className="text-rose-300">{preview.refused}</p>}
      {preview.output.length > 0 && <CodeBlock label="Dry run" text={preview.output.join("\n")} maxHeight />}
      <div className="flex gap-2">
        <Button disabled={busy || !!preview.refused} onClick={onRun}>{action === "remove" ? "Remove them" : action === "upgrade_all" ? "Upgrade" : "Install"}</Button>
        <Button variant="outline" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

/** Install, remove, refresh and upgrade with the node's own package manager; shows the job's live output. */
export function PackageActions({ nodeId, inv }: { nodeId: number; inv: SystemInventory }) {
  const qc = useQueryClient();
  const start = useStartPackageJob(nodeId);
  const [jobId, setJobId] = useState<string | null>(null);
  const [names, setNames] = useState("");
  const job = usePackageJob(nodeId, jobId);
  const preview = usePreviewPackages(nodeId);
  const [plan, setPlan] = useState<{ action: ChangeAction; packages?: string[]; preview: PackagePreview } | null>(null);
  const running = start.isPending || preview.isPending || job.data?.state === "running";
  // Install, remove and upgrade first show what the package manager says it would do.
  const review = (action: "install" | "remove" | "upgrade_all", packages?: string[]) => {
    setPlan(null);
    preview.mutate({ action, packages }, { onSuccess: (p) => setPlan({ action, packages, preview: p }) });
  };
  const go = async (action: ChangeAction, packages?: string[]) => {
    let allow = false;
    if (action === "upgrade_all" && inv.netboot) {
      allow = await confirmDialog({
        title: "Upgrade a network-booted node",
        message: `This node boots from the network (${inv.netboot_reason}). A kernel upgrade can leave it unable to boot. Upgrade anyway?`,
        confirmLabel: "Upgrade anyway",
        danger: true,
      });
      if (!allow) return;
    }
    setPlan(null);
    start.mutate({ action, packages, allow_netboot: allow }, {
      onSuccess: (r) => { setJobId(r.job_id); qc.removeQueries({ queryKey: ["nodes", nodeId, "system", "job"] }); },
    });
  };
  const list = names.split(/[\s,]+/).filter(Boolean);
  // Reading the system again once a job ends shows what changed.
  const state = job.data?.state;
  useEffect(() => { if (state && state !== "running") qc.invalidateQueries({ queryKey: ["nodes", nodeId, "system"], exact: true }); }, [state, qc, nodeId]);
  return (
    <Card title="Change packages">
      {start.error && <ErrorState error={start.error} />}
      {preview.error && <ErrorState error={preview.error} />}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <input aria-label="Package names" placeholder="package names, e.g. htop curl" value={names} onChange={(e) => setNames(e.target.value)}
          className="min-w-48 flex-1 rounded-lg border border-slate-600 bg-slate-950/80 px-3 py-1.5 placeholder:text-slate-500" />
        <Button disabled={running || list.length === 0} onClick={() => review("install", list)}>Install</Button>
        <Button variant="outline" disabled={running || list.length === 0} onClick={() => review("remove", list)}>Remove</Button>
        <Button variant="outline" disabled={running} onClick={() => go("refresh")}>Refresh lists</Button>
        <Button variant="outline" disabled={running} onClick={() => review("upgrade_all")}>Upgrade all</Button>
      </div>
      {plan && <PackagePlan action={plan.action} packages={plan.packages} preview={plan.preview} manager={inv.package_manager} busy={running}
        onRun={() => go(plan.action, plan.packages)} onCancel={() => setPlan(null)} />}
      {job.data && (
        <div className="mt-3 space-y-2">
          <div className="flex items-center gap-2 text-sm">
            <JobStatus state={job.data.state} error={job.data.error} />
          </div>
          <CodeBlock label="Package output" text={job.data.lines.join("\n")} maxHeight />
        </div>
      )}
      {job.error && <ErrorState error={job.error} />}
    </Card>
  );
}

/**
 * How a package job ended. Only "succeeded" is green: "interrupted" (the job was lost when the agent
 * or node restarted) and "unknown" are amber with the agent's explanation, and any state this
 * version does not know is shown as a warning, never as a success.
 */
export function JobStatus({ state, error }: { state: string; error?: string }) {
  const tone = state === "succeeded" ? "active" : state === "running" ? "provisioning" : state === "failed" ? "failed" : "degraded";
  const known = ["running", "succeeded", "failed", "interrupted", "unknown"].includes(state);
  return (
    <>
      <StatusBadge status={tone} label={state} />
      {state !== "succeeded" && state !== "running" && (error || !known) && (
        <span className={state === "failed" ? "text-rose-300" : "text-amber-300"}>{error || `The job ended in a state this page does not know (${state}); check the node before trying again.`}</span>
      )}
    </>
  );
}

/** The controller answers 501 when the node's agent does not know this request yet. */
/** The two things about the node's system that matter when changing it, kept on every system tab: a network boot and what the read could not see. */
function SystemNotices({ inv }: { inv: SystemInventory }) {
  const warnings = inv.warnings ?? [];
  if (!inv.netboot && warnings.length === 0) return null;
  return (
    <div className="space-y-2">
      {inv.netboot && (
        <p className="rounded-md bg-amber-400/10 p-2 text-sm text-amber-300 ring-1 ring-inset ring-amber-400/30">
          This node boots from the network ({inv.netboot_reason}). Storage and network changes will stay off for it.
        </p>
      )}
      {warnings.length > 0 && <ul className="list-disc pl-5 text-xs text-slate-400">{warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
    </div>
  );
}

/** The node's operating system, read live from its agent. Shown on the node's Overview; the system tabs hold the sections that act on it. */
export function OperatingSystemCard({ nodeId }: { nodeId: number }) {
  const q = useNodeSystem(nodeId);
  if (q.isLoading) return <Card title="Operating system"><Loading /></Card>;
  if (isAgentTooOld(q.error)) return null; // the Details card above still describes the node; the system tabs explain the agent
  if (q.error || !q.data) return <Card title="Operating system"><ErrorState error={q.error ?? new Error("No answer from the node")} /></Card>;
  const inv = q.data.inventory;
  return (
    <Card
      title="Operating system"
      action={<Button variant="outline" disabled={q.isFetching} onClick={() => q.refetch()}>
        <RefreshCw size={14} className={clsx("mr-1 inline", q.isFetching && "animate-spin")} />Refresh
      </Button>}
    >
      <dl className="grid grid-cols-2 gap-4 text-sm md:grid-cols-4">
        {([
          ["System", inv.os_name || "–"], ["Hostname", inv.hostname || "–"], ["Architecture", inv.architecture || "–"],
          ["Packages", inv.package_manager || "none found"], ["Read", fmtTime(q.data.collected_at)],
        ] as [string, string][]).map(([k, v]) => <div key={k}><dt className="text-slate-500">{k}</dt><dd className="font-medium">{v}</dd></div>)}
      </dl>
      <div className="mt-3"><SystemNotices inv={inv} /></div>
    </Card>
  );
}

export const isAgentTooOld = (e: unknown) => e instanceof ApiError && e.status === 501;

export function AgentTooOld() {
  return <Card title="Operating system"><Empty>This node&apos;s agent is too old for this view. Update the agent on the node to see its disks, services and updates.</Empty></Card>;
}

function flatten(devs: BlockDevice[] = [], depth = 0): { d: BlockDevice; depth: number }[] {
  return devs.flatMap((d) => [{ d, depth }, ...flatten(d.children, depth + 1)]);
}

/** Disks and partitions that hold a filesystem and are not mounted anywhere: what can be mounted. */
export function mountableDevices(inv: SystemInventory): BlockDevice[] {
  const skip = new Set(["", "swap", "LVM2_member", "crypto_LUKS", "linux_raid_member", "zfs_member"]);
  return flatten(inv.block_devices).map((r) => r.d)
    .filter((d) => d.path && !d.mountpoint && d.type !== "loop" && d.type !== "rom" && d.fstype && !skip.has(d.fstype));
}

/** Mounts a person may take off: those under /mnt and /media. The node refuses the ones it needs. */
export function unmountable(inv: SystemInventory): string[] {
  return (inv.mounts ?? []).map((m) => m.target).filter((t) => t.startsWith("/mnt/") || t.startsWith("/media/"));
}

export interface MountValues { action: "mount" | "unmount"; device: string; mountpoint: string; persist: boolean; readOnly: boolean; allowShared?: boolean }

export function mountRequest(v: MountValues): SystemChangeRequest | null {
  const mountpoint = v.mountpoint.trim();
  if (!mountpoint) return null;
  if (v.action === "unmount") return { kind: "mount", storage_action: "unmount", mountpoint, persist: v.persist || undefined };
  if (!v.device) return null;
  return { kind: "mount", storage_action: "mount", device: v.device, mountpoint, persist: v.persist || undefined, read_only: v.readOnly || undefined, allow_shared: v.allowShared || undefined };
}

/**
 * Mount or unmount a disk. The node checks it first and shows what it would do; it is never forced, and
 * the node puts it back by itself unless it is confirmed.
 */
export function MountControls({ nodeId, inv }: { nodeId: number; inv: SystemInventory }) {
  const [action, setAction] = useState<"mount" | "unmount">("mount");
  const [device, setDevice] = useState("");
  const [mountpoint, setMountpoint] = useState("");
  const [persist, setPersist] = useState(false);
  const [readOnly, setReadOnly] = useState(false);
  const [allowShared, setAllowShared] = useState(false);
  const [fstabTicked, setFstabTicked] = useState(false); // ticked for them once; if they untick it, it stays unticked
  const plan = usePlanSystemChange(nodeId);
  const apply = useApplySystemChange(nodeId);
  const devices = mountableDevices(inv);
  const mounted = unmountable(inv);
  const req = mountRequest({ action, device, mountpoint, persist, readOnly, allowShared });
  const reset = () => { plan.reset(); apply.reset(); };
  const choose = (a: "mount" | "unmount") => { setAction(a); setDevice(""); setMountpoint(""); setPersist(false); setReadOnly(false); setAllowShared(false); setFstabTicked(false); reset(); };
  // A mount that /etc/fstab brings back at boot is taken out of it too, unless the person unticks that.
  const review = () => {
    if (!req) return;
    plan.mutate(req, { onSuccess: (p) => {
      if (p.in_fstab && action === "unmount" && !persist && !fstabTicked) { setFstabTicked(true); setPersist(true); plan.mutate({ ...req, persist: true }); }
    } });
  };
  const field = "rounded-lg border border-slate-600 bg-slate-950/80 px-3 py-1.5";
  return (
    <Card title="Mount a disk">
      <div className="flex flex-wrap gap-2 text-sm" role="tablist" aria-label="Mount or unmount">
        <Button variant={action === "mount" ? "default" : "outline"} onClick={() => choose("mount")}>Mount</Button>
        <Button variant={action === "unmount" ? "default" : "outline"} onClick={() => choose("unmount")}>Unmount</Button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        {action === "mount" ? <>
          <select aria-label="Disk or partition" value={device} onChange={(e) => { setDevice(e.target.value); setAllowShared(false); reset(); }} className={field}>
            <option value="">{devices.length ? "Choose a disk or partition" : "Nothing unmounted with a filesystem"}</option>
            {devices.map((d) => <option key={d.path} value={d.path}>{d.path} · {d.fstype}{d.size_bytes ? ` · ${fmtBytes(d.size_bytes)}` : ""}</option>)}
          </select>
          <input aria-label="Mount point" placeholder="/mnt/data" value={mountpoint} onChange={(e) => { setMountpoint(e.target.value); setAllowShared(false); reset(); }} className={clsx(field, "min-w-40 flex-1 placeholder:text-slate-500")} />
        </> : (
          <select aria-label="Mounted at" value={mountpoint} onChange={(e) => { setMountpoint(e.target.value); setFstabTicked(false); reset(); }} className={field}>
            <option value="">{mounted.length ? "Choose a mount" : "Nothing under /mnt or /media"}</option>
            {mounted.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        )}
        <Button disabled={!req || plan.isPending || apply.isPending} onClick={review}>Review</Button>
      </div>
      <div className="mt-2 flex flex-wrap gap-4 text-sm text-slate-300">
        <label className="flex items-center gap-2"><input type="checkbox" checked={persist} onChange={(e) => { setPersist(e.target.checked); reset(); }} />
          {action === "mount" ? "Keep it mounted after restarts" : "Also stop it being mounted at boot"}</label>
        {action === "mount" && <label className="flex items-center gap-2"><input type="checkbox" checked={readOnly} onChange={(e) => { setReadOnly(e.target.checked); reset(); }} />Read only</label>}
      </div>
      {action === "mount" && <SharedDiskNotice kind={plan.data?.shared_kind} readOnly={readOnly} allow={allowShared} onAllow={(v) => { setAllowShared(v); reset(); }} onReadOnly={() => { setReadOnly(true); setAllowShared(false); reset(); }} />}
      <LatestChange nodeId={nodeId} />
      {plan.error && <PlanError error={plan.error} />}
      {plan.data && <ChangePlan plan={plan.data} busy={apply.isPending} onApply={() => { if (req) { apply.mutate(req); setAllowShared(false); } }} />}
      <ChangeOutcome result={apply.data} error={apply.error} />
    </Card>
  );
}

/**
 * An iSCSI, Fibre Channel or NBD disk may be in use by another machine, and two machines writing to one
 * filesystem corrupt it. Read only is offered first; writing needs its own, separate confirmation.
 */
export function SharedDiskNotice({ kind, readOnly, allow, onAllow, onReadOnly }: {
  kind?: string; readOnly: boolean; allow: boolean; onAllow: (v: boolean) => void; onReadOnly: () => void;
}) {
  if (!kind) return null;
  return (
    <div className="mt-3 rounded-lg bg-amber-400/10 p-3 text-sm ring-1 ring-inset ring-amber-400/30" role="alert" aria-label="Shared disk">
      <p className="text-amber-300">This is an {kind}. Other machines may be using it, and two machines writing to the same filesystem can destroy it.</p>
      {readOnly
        ? <p className="mt-1 text-slate-300">It will be mounted read only.</p>
        : <div className="mt-2 flex flex-wrap items-center gap-3">
            <Button variant="outline" onClick={onReadOnly}>Mount it read only instead</Button>
            <label className="flex items-center gap-2 text-amber-300">
              <input type="checkbox" checked={allow} onChange={(e) => onAllow(e.target.checked)} />
              I know that no other machine writes to this disk, and I want it mounted for writing.
            </label>
          </div>}
    </div>
  );
}

export function Storage({ inv }: { inv: SystemInventory }) {
  const rows = flatten(inv.block_devices);
  const mounts = inv.mounts ?? [];
  return (
    <div className="space-y-4">
      <Card title="Disks">
        {rows.length === 0 ? <Empty>No disks reported.</Empty> : (
          <DataTable rows={rows} rowKey={(r) => r.d.path ?? r.d.name} columns={[
            { header: "Device", cell: (r) => <span style={{ paddingLeft: r.depth * 16 }} className="font-mono">{r.d.name}</span> },
            { header: "Type", cell: (r) => r.d.type ?? "–" },
            { header: "Size", cell: (r) => (r.d.size_bytes ? fmtBytes(r.d.size_bytes) : "–") },
            { header: "Model", cell: (r) => r.d.model || "–" },
            { header: "Filesystem", cell: (r) => [r.d.fstype, r.d.label].filter(Boolean).join(" · ") || "–" },
            { header: "Mounted at", cell: (r) => r.d.mountpoint || "–" },
            { header: "Flags", cell: (r) => [r.d.removable && "removable", r.d.read_only && "read only"].filter(Boolean).join(", ") },
          ]} />
        )}
      </Card>
      <Card title="Mounts">
        {mounts.length === 0 ? <Empty>No mounts reported.</Empty> : (
          <DataTable rows={mounts} rowKey={(m) => m.target} columns={[
            { header: "Mount point", cell: (m) => <span className="font-mono">{m.target}</span> },
            { header: "Source", cell: (m) => <span className="font-mono">{m.source}</span> },
            { header: "Type", cell: (m) => <>{m.fstype}{m.network && <StatusBadge status="network" label="network" />}</> },
            { header: "Used", cell: (m) => <Usage used={m.used_bytes} total={m.total_bytes} /> },
          ]} />
        )}
      </Card>
    </div>
  );
}

/** Disk health from the disks' own SMART data, with how old the reading is and a Refresh. */
export function DiskHealthCard({ nodeId }: { nodeId: number }) {
  const q = useDiskHealth(nodeId);
  const refresh = useRefreshDiskHealth(nodeId);
  const [lastClick, setLastClick] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(t); }, []);
  if (q.isLoading) return <Card title="Disk health"><Empty>Reading the disks…</Empty></Card>;
  if (q.error || !q.data) return <Card title="Disk health"><ErrorState error={q.error ?? new Error("No answer")} /></Card>;
  const wait = now - lastClick < 60_000;
  return (
    <DiskHealthView data={q.data} action={
      <Button variant="outline" disabled={refresh.isPending || wait} onClick={() => { setLastClick(Date.now()); refresh.mutate(); }}>
        <RefreshCw size={14} className={clsx("mr-1 inline", refresh.isPending && "animate-spin")} />Refresh
      </Button>
    } />
  );
}

/** "read just now", "read 7 min ago". */
export function readAge(seconds?: number): string {
  if (seconds == null) return "";
  if (seconds < 60) return "read just now";
  const m = Math.round(seconds / 60);
  return m < 60 ? `read ${m} min ago` : `read ${Math.round(m / 60)} h ago`;
}

const VERDICT_TONE = { ok: "active", warning: "degraded", failing: "failed", asleep: "pending", unknown: "pending" } as const;

export function DiskHealthView({ data, action }: { data: DiskHealthResponse; action?: React.ReactNode }) {
  const disks = data.disks ?? [];
  return (
    <Card title="Disk health" action={<div className="flex items-center gap-3 text-xs text-slate-400">{readAge(data.age_seconds)}{action}</div>}>
      {data.message && <p className="mb-2 text-sm text-amber-300">{data.message}</p>}
      {disks.length === 0 ? (data.message ? null : <Empty>No disks to check.</Empty>) : (
        <DataTable rows={disks} rowKey={(d) => d.device} columns={[
          { header: "Disk", cell: (d) => <><span className="font-mono">{d.device}</span>{d.model && <span className="ml-2 text-slate-400">{d.model}</span>}</> },
          { header: "Health", cell: (d) => <StatusBadge status={VERDICT_TONE[d.verdict] ?? "pending"} label={d.verdict} /> },
          { header: "Temperature", cell: (d) => (d.temperature_c ? `${d.temperature_c} °C` : "–") },
          { header: "Powered on", cell: (d) => (d.power_on_hours ? `${Math.round(d.power_on_hours / 24)} days` : "–") },
          { header: "Wear", cell: (d) => ((d.percent_used ?? 0) >= 0 ? `${d.percent_used ?? 0}% used` : "–") },
          { header: "Notes", cell: (d) => (d.notes ?? []).join("; ") || "–" },
        ]} />
      )}
    </Card>
  );
}

function Usage({ used = 0, total = 0 }: { used?: number; total?: number }) {
  if (!total) return <>–</>;
  const pct = Math.round((used / total) * 100);
  return (
    <div className="min-w-32">
      <div className="h-1.5 rounded bg-slate-700/60"><div className={clsx("h-1.5 rounded", pct > 90 ? "bg-rose-400" : pct > 75 ? "bg-amber-400" : "bg-emerald-400")} style={{ width: `${pct}%` }} /></div>
      <div className="mt-0.5 text-xs text-slate-400">{fmtBytes(used)} of {fmtBytes(total)} ({pct}%)</div>
    </div>
  );
}

/** Services plus what an admin may do to them; kept apart so the plain list renders without a session. */
function ServicesWithActions({ inv, nodeId }: { inv: SystemInventory; nodeId: number }) {
  const { can } = useAuth();
  const act = useServiceAction(nodeId);
  const [logUnit, setLogUnit] = useState<string | null>(null);
  const logs = useServiceLogs(nodeId, logUnit);
  const run = async (unit: string, action: ServiceActionName) => {
    if (action === "stop" || action === "disable") {
      const verb = action === "stop" ? "Stop" : "Disable";
      if (!(await confirmDialog({ title: `${verb} service`, message: `${verb} ${unit} on this node?`, confirmLabel: verb, danger: true }))) return;
    }
    act.mutate({ unit, action });
  };
  return (
    <div className="space-y-4">
      {act.error && <ErrorState error={act.error} />}
      {/* Logs often hold tokens and passwords, so the controller shows them to admins only. */}
      <Services inv={inv} onLogs={can("admin") ? setLogUnit : undefined} onAction={can("admin") ? run : undefined} busy={act.isPending} />
      {logUnit && (
        <Card title={`Log: ${logUnit}`} action={<Button variant="outline" onClick={() => setLogUnit(null)}>Close</Button>}>
          {logs.isLoading ? <Loading /> : logs.error ? <ErrorState error={logs.error} /> :
            (logs.data?.lines.length ?? 0) === 0 ? <Empty>Nothing in the journal for this service.</Empty> :
            <CodeBlock label="Service log" text={logs.data!.lines.join("\n")} maxHeight />}
        </Card>
      )}
    </div>
  );
}

export function Services({ inv, onLogs, onAction, busy }: {
  inv: SystemInventory; onLogs?: (unit: string) => void; onAction?: (unit: string, action: ServiceActionName) => void; busy?: boolean;
}) {
  const [filter, setFilter] = useState("");
  const [onlyRunning, setOnlyRunning] = useState(true);
  if (inv.init_system !== "systemd") return <Card title="Services"><Empty>This node does not use systemd, so services are not listed yet.</Empty></Card>;
  const rows = (inv.services ?? []).filter((s) =>
    (!onlyRunning || s.sub_state === "running" || s.active_state === "failed") &&
    (s.name + " " + (s.description ?? "")).toLowerCase().includes(filter.toLowerCase()));
  return (
    <Card title={`Services (${rows.length})`} action={
      <div className="flex items-center gap-3 text-sm">
        <label className="flex items-center gap-1"><input data-unguarded type="checkbox" checked={onlyRunning} onChange={(e) => setOnlyRunning(e.target.checked)} />Running or failed</label>
        <input data-unguarded aria-label="Filter services" placeholder="Filter" value={filter} onChange={(e) => setFilter(e.target.value)} className="w-40 rounded-lg border border-slate-600 bg-slate-950/80 px-3 py-1 placeholder:text-slate-500" />
      </div>}>
      {rows.length === 0 ? <Empty>No services match.</Empty> : (
        <DataTable rows={rows} rowKey={(s) => s.name} columns={[
          { header: "Service", mono: true, cell: (s) => s.name },
          { header: "State", cell: (s) => <StatusBadge status={s.active_state === "failed" ? "failed" : s.sub_state === "running" ? "active" : "pending"} label={s.sub_state || s.active_state} /> },
          { header: "Starts at boot", cell: (s) => s.enabled_state || "–" },
          { header: "Description", cell: (s) => s.description || "" },
          ...(onLogs ? [{ header: "Actions", action: true, cell: (s: ServiceEntry) => (
            <div className="flex flex-wrap gap-1">
              <Button variant="outline" onClick={() => onLogs(s.name)}>Log</Button>
              {onAction && <>
                <Button variant="outline" disabled={busy} onClick={() => onAction(s.name, "restart")}>Restart</Button>
                <Button variant="outline" disabled={busy} onClick={() => onAction(s.name, s.sub_state === "running" ? "stop" : "start")}>{s.sub_state === "running" ? "Stop" : "Start"}</Button>
                <Button variant="outline" disabled={busy || !["enabled", "disabled"].includes(s.enabled_state ?? "")} onClick={() => onAction(s.name, s.enabled_state === "enabled" ? "disable" : "enable")}>{s.enabled_state === "enabled" ? "Disable" : "Enable"}</Button>
              </>}
            </div>) }] : []),
        ]} />
      )}
    </Card>
  );
}

/** How many waiting updates are of each kind. An update the node cannot classify is counted as unknown, never as ordinary. */
export function updateCounts(ups: PackageUpdate[]): { security: number; other: number; unknown: number } {
  const c = { security: 0, other: 0, unknown: 0 };
  for (const u of ups) {
    if (u.security === "security") c.security++;
    else if (u.security === "other") c.other++;
    else c.unknown++;
  }
  return c;
}

/** The one line about the kinds of update waiting. */
export function updateCountsText(ups: PackageUpdate[]): string {
  if (ups.length === 0) return "";
  const c = updateCounts(ups);
  const parts = [`${c.security} security`, `${c.other} other`];
  if (c.unknown > 0) parts.push(`${c.unknown} the node cannot tell`);
  return parts.join(", ");
}

const kindText = (k?: string) => (k === "security" ? "security" : k === "other" ? "other" : "cannot tell");

/** What the page says about a restart: needed, not needed, or not known (and why). */
export function restartText(r?: RestartInfo): { tone: "warn" | "ok" | "muted"; text: string } {
  if (!r) return { tone: "muted", text: "This node's agent does not say whether a restart is needed." };
  if (r.state === "yes") return { tone: "warn", text: `This node needs a restart${r.reasons?.length ? `: ${r.reasons.join(", ")}` : ""}.` };
  if (r.state === "no") return { tone: "ok", text: "This node does not need a restart." };
  return { tone: "muted", text: `Whether this node needs a restart cannot be told${r.unknown_reason ? `: ${r.unknown_reason}` : ""}.` };
}

export function Updates({ inv }: { inv: SystemInventory }) {
  const ups = inv.updates ?? [];
  if (!inv.package_manager) return <Card title="Updates"><Empty>No supported package manager was found on this node.</Empty></Card>;
  const restart = restartText(inv.restart);
  const tone = restart.tone === "warn" ? "text-amber-300" : restart.tone === "ok" ? "text-emerald-300" : "text-slate-400";
  return (
    <Card title={`Updates available (${ups.length})`}>
      <p className="mb-3 text-xs text-slate-400">From {inv.package_manager}&apos;s own package lists, which may be out of date. Installing and upgrading come in a later step.</p>
      <p className={`mb-3 text-sm ${tone}`}>{restart.text}</p>
      {ups.length === 0 ? <Empty>Everything the package lists know about is up to date.</Empty> : (
        <>
          <p className="mb-2 text-sm text-slate-300">{updateCountsText(ups)}</p>
          <DataTable rows={ups} rowKey={(u) => u.name} columns={[
            { header: "Package", cell: (u) => <span className="font-mono">{u.name}</span> },
            { header: "Installed", cell: (u) => u.current_version || "–" },
            { header: "Available", cell: (u) => u.new_version || "–" },
            { header: "Kind", cell: (u) => <span className={u.security === "security" ? "text-rose-300" : u.security === "other" ? "text-slate-300" : "text-amber-300"}>{kindText(u.security)}</span> },
          ]} />
        </>
      )}
    </Card>
  );
}

export function TimeAndDns({ inv }: { inv: SystemInventory }) {
  const t = inv.time ?? {};
  const d = inv.dns ?? {};
  const list = (xs?: string[]) => (xs && xs.length ? xs.join(", ") : "–");
  const rows: [string, string][] = [
    ["Time zone", t.timezone || "–"],
    ["Clock synchronised", t.synchronized ? "yes" : "no"],
    ["Network time", t.ntp_enabled ? "on" : "off"],
    ["Time service", t.service || "none found"],
    ["Time servers", list(t.servers)],
    ["DNS servers", list(d.servers)],
    ["Search domains", list(d.search)],
    ["Managed by", d.resolver || "–"],
  ];
  return (
    <Card title="Time and DNS">
      <dl className="grid grid-cols-2 gap-4 text-sm md:grid-cols-4">
        {rows.map(([k, v]) => <div key={k}><dt className="text-slate-500">{k}</dt><dd className="font-medium break-all">{v}</dd></div>)}
      </dl>
    </Card>
  );
}

const CHANGE_KINDS = [
  { kind: "hostname", label: "Node name" },
  { kind: "timezone", label: "Time zone" },
  { kind: "ntp", label: "Time servers" },
  { kind: "dns", label: "DNS" },
  { kind: "network", label: "Network device" },
] as const;

const words = (v: string) => v.split(/[\s,]+/).filter(Boolean);

/** Builds the request for a form's values; null while a required value is missing. */
export interface ChangeValues { text: string; search: string; method?: "dhcp" | "static"; address?: string; gateway?: string; allowPath?: boolean }

export function changeRequest(kind: SystemChangeRequest["kind"], v: ChangeValues, allowNetboot: boolean): SystemChangeRequest | null {
  const text = v.text.trim();
  if (!text) return null;
  switch (kind) {
    case "network": {
      const method = v.method ?? "dhcp";
      const address = (v.address ?? "").trim();
      if (method === "static" && !address) return null;
      return { kind, interface: text, ipv4_method: method, ipv4_address: method === "static" ? address : undefined,
        ipv4_gateway: method === "static" ? (v.gateway ?? "").trim() || undefined : undefined, allow_path: v.allowPath || undefined };
    }
    case "hostname": return { kind, hostname: text };
    case "timezone": return { kind, timezone: text };
    case "ntp": return { kind, ntp_servers: words(text) };
    default: return { kind, dns_servers: words(text), dns_search: words(v.search), allow_netboot: allowNetboot || undefined };
  }
}

/**
 * Change the node's name, time zone, time servers or DNS. Every change is first checked by the node and
 * shown here; once applied, the node rolls it back by itself unless it can still be reached and shows the
 * new settings, so a typo cannot cut the node off.
 */
export function SystemChanges({ nodeId, inv }: { nodeId: number; inv: SystemInventory }) {
  const [kind, setKind] = useState<SystemChangeRequest["kind"]>("hostname");
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const [allowNetboot, setAllowNetboot] = useState(false);
  const [method, setMethod] = useState<"dhcp" | "static">("dhcp");
  const [address, setAddress] = useState("");
  const [gateway, setGateway] = useState("");
  const [allowPath, setAllowPath] = useState(false);
  const plan = usePlanSystemChange(nodeId);
  const apply = useApplySystemChange(nodeId);
  const req = changeRequest(kind, { text, search, method, address, gateway, allowPath }, allowNetboot);
  const reset = () => { plan.reset(); apply.reset(); };
  // A tick belongs to the change in front of the person: other text, or an applied change, starts unticked.
  const untick = () => { setAllowNetboot(false); setAllowPath(false); };
  const pick = (k: SystemChangeRequest["kind"]) => {
    setKind(k); setText(""); setSearch(""); setMethod("dhcp"); setAddress(""); setGateway(""); setAllowPath(false); setAllowNetboot(false); reset();
  };
  const hint: Record<string, string> = {
    hostname: inv.hostname ?? "pi-04", timezone: inv.time?.timezone || "Europe/Berlin",
    ntp: (inv.time?.servers ?? []).join(" ") || "192.168.4.1 pool.ntp.org", dns: (inv.dns?.servers ?? []).join(" ") || "192.168.4.1",
    network: "interface, for example eth0",
  };
  return (
    <Card title="Change settings">
      <div className="flex flex-wrap gap-2 text-sm" role="tablist" aria-label="What to change">
        {CHANGE_KINDS.map((k) => (
          <Button key={k.kind} variant={kind === k.kind ? "default" : "outline"} onClick={() => pick(k.kind)}>{k.label}</Button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <input aria-label={kind === "network" ? "Interface" : "New value"} placeholder={hint[kind]} value={text} onChange={(e) => { setText(e.target.value); untick(); plan.reset(); apply.reset(); }}
          className="min-w-48 flex-1 rounded-lg border border-slate-600 bg-slate-950/80 px-3 py-1.5 placeholder:text-slate-500" />
        {kind === "dns" && (
          <input aria-label="Search domains" placeholder="search domains (optional)" value={search} onChange={(e) => { setSearch(e.target.value); untick(); plan.reset(); apply.reset(); }}
            className="min-w-48 flex-1 rounded-lg border border-slate-600 bg-slate-950/80 px-3 py-1.5 placeholder:text-slate-500" />
        )}
        <Button disabled={!req || plan.isPending || apply.isPending} onClick={() => req && plan.mutate(req)}>Review</Button>
      </div>
      {kind === "network" && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <select aria-label="Address method" value={method} onChange={(e) => { setMethod(e.target.value as "dhcp" | "static"); untick(); reset(); }}
            className="rounded-lg border border-slate-600 bg-slate-950/80 px-3 py-1.5">
            <option value="dhcp">DHCP (automatic)</option>
            <option value="static">Fixed address</option>
          </select>
          {method === "static" && <>
            <input aria-label="Address" placeholder="192.168.4.20/24" value={address} onChange={(e) => { setAddress(e.target.value); untick(); reset(); }}
              className="min-w-40 flex-1 rounded-lg border border-slate-600 bg-slate-950/80 px-3 py-1.5 placeholder:text-slate-500" />
            <input aria-label="Gateway" placeholder="gateway (optional)" value={gateway} onChange={(e) => { setGateway(e.target.value); untick(); reset(); }}
              className="min-w-40 flex-1 rounded-lg border border-slate-600 bg-slate-950/80 px-3 py-1.5 placeholder:text-slate-500" />
          </>}
          <label className="flex items-center gap-2 text-amber-300">
            <input type="checkbox" checked={allowPath} onChange={(e) => { setAllowPath(e.target.checked); reset(); }} />
            If this is the connection this node is reached through, I understand it can lose it. It rolls back by itself unless it is confirmed.
          </label>
        </div>
      )}
      {kind === "dns" && inv.netboot && (
        <label className="mt-2 flex items-center gap-2 text-sm text-amber-300">
          <input type="checkbox" checked={allowNetboot} onChange={(e) => setAllowNetboot(e.target.checked)} />
          This node boots from the network ({inv.netboot_reason}). I understand a wrong DNS setting can cut it off from its boot server.
        </label>
      )}
      <LatestChange nodeId={nodeId} />
      {plan.error && <PlanError error={plan.error} />}
      {plan.data && <ChangePlan plan={plan.data} busy={apply.isPending} onApply={() => { if (req) { apply.mutate(req); untick(); } }} />}
      <ChangeOutcome result={apply.data} error={apply.error} />
    </Card>
  );
}

/** The newest change on the node, with a button to try its rollback again when that failed. */
export function LatestChange({ nodeId }: { nodeId: number }) {
  const latest = useLatestSystemChange(nodeId);
  const retry = useRetryRollback(nodeId);
  return <StuckChange result={latest.data ?? undefined} onRetry={(id) => retry.mutate(id)} busy={retry.isPending} error={retry.error} />;
}

/**
 * The newest change when it has not ended well: still waiting to be confirmed, being rolled back, or a
 * rollback that could not finish (the node may still be on the new setting).
 */
export function StuckChange({ result, onRetry, busy, error }: { result?: SystemChangeResult; onRetry?: (changeId: string) => void; busy?: boolean; error?: unknown }) {
  if (!result || !["pending_confirm", "reverting", "applying", "failed"].includes(result.state)) return null;
  const failed = result.state === "failed";
  return (
    <div className={clsx("mt-3 rounded-lg p-3 text-sm ring-1 ring-inset", failed ? "bg-rose-400/10 ring-rose-400/30" : "bg-amber-400/10 ring-amber-400/30")} role="status" aria-label="Latest change">
      <div className="flex items-center gap-2">
        <StatusBadge status={failed ? "failed" : "degraded"} label={result.state.replace(/_/g, " ")} />
        <span className="font-medium text-slate-100">{result.summary}</span>
      </div>
      {result.detail && <p className={clsx("mt-1", failed ? "text-rose-300" : "text-amber-300")}>{result.detail}</p>}
      {result.state === "reverting" && <p className="mt-1 text-slate-400">The node is putting the old setting back and keeps trying until it works.</p>}
      {result.can_retry_rollback && onRetry && (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <Button variant="outline" disabled={busy} onClick={() => onRetry(result.change_id)}>Try the rollback again</Button>
          <span className="text-xs text-slate-400">Put right whatever stopped it first (NetworkManager running, the link back), then try. Nothing else changes until it ends.</span>
        </div>
      )}
      {!!error && <ErrorState error={error instanceof Error ? error : new Error("The node did not accept that")} />}
    </div>
  );
}

/** What the node says a change would do. A refused change cannot be applied. */
export function ChangePlan({ plan, busy, blocked, onApply }: { plan: SystemChangePlan; busy?: boolean; blocked?: boolean; onApply: () => void }) {
  return (
    <div className="mt-3 space-y-2 rounded-lg border border-slate-600 bg-slate-950/60 p-3 text-sm" role="group" aria-label="Review the change">
      <p className="font-medium text-slate-100">{plan.summary}</p>
      <p className="text-slate-300"><span className="text-slate-500">Now:</span> {plan.before || "–"}<br /><span className="text-slate-500">After:</span> {plan.after || "–"}</p>
      {plan.steps.length > 0 && <ul className="list-disc pl-5 text-slate-300">{plan.steps.map((s) => <li key={s}>{s}</li>)}</ul>}
      {plan.warnings.map((w) => <p key={w} className="text-amber-300">{w}</p>)}
      {(plan.kept_open?.length ?? 0) > 0 && (
        <div className="text-slate-300"><p className="text-slate-500">Stays open whatever the rule says:</p>
          <ul className="list-disc pl-5">{plan.kept_open!.map((k) => <li key={k}>{k}</li>)}</ul></div>
      )}
      {plan.refused
        ? <p className="text-rose-300">{plan.refused}</p>
        : <p className="text-slate-400">If the node cannot be reached afterwards, or does not show the new setting, it puts the old one back by itself within two minutes.</p>}
      <Button disabled={busy || blocked || !!plan.refused} onClick={onApply}>Apply</Button>
    </div>
  );
}

/** How an applied change ended: confirmed, or left for the node to roll back. */
/** Why a plan could not be made. An agent that does not know the change says so in words, not as a bare error. */
export function PlanError({ error }: { error: unknown }) {
  if (isAgentTooOld(error)) return <AgentTooOldForChange />;
  return <ErrorState error={error} />;
}

export function AgentTooOldForChange() {
  return <div className="mt-3 text-sm text-amber-300" role="alert">This node&apos;s agent is too old for this change. Update the agent on the node, then try again.</div>;
}

export function ChangeOutcome({ result, error }: { result?: SystemChangeResult; error?: unknown }) {
  if (isAgentTooOld(error)) return <AgentTooOldForChange />;
  if (error) return <div className="mt-3 text-sm text-rose-300" role="alert">{error instanceof Error ? error.message : String(error)}</div>;
  if (!result) return null;
  const ok = result.state === "confirmed";
  return (
    <div className="mt-3 flex items-center gap-2 text-sm">
      <StatusBadge status={ok ? "active" : "degraded"} label={result.state.replace(/_/g, " ")} />
      <span className={ok ? "text-slate-300" : "text-amber-300"}>{ok ? `${result.summary}: the node answered with the new setting, so it was kept.` : result.detail || result.summary}</span>
    </div>
  );
}


/** The node's firewall: what is in control, its policy and rules, and what is listening. Read only. */
export function FirewallCard({ nodeId, inv }: { nodeId: number; inv?: SystemInventory }) {
  const q = useFirewall(nodeId);
  if (q.isLoading) return <Card title="Firewall"><Empty>Reading the firewall…</Empty></Card>;
  if (q.error || !q.data) return <Card title="Firewall"><ErrorState error={q.error ?? new Error("No answer")} /></Card>;
  return <><FirewallView data={q.data} />{inv && <FirewallControls nodeId={nodeId} data={q.data} inv={inv} />}</>;
}

export type FirewallVerb = "allow" | "deny" | "remove" | "enable" | "disable";
export interface FirewallValues { action: FirewallVerb; port: string; protocol: "tcp" | "udp"; source: string; backend: string; allowNetboot: boolean }

const PORT_PATTERN = /^\d{1,5}(:\d{1,5})?$/;

/** The request for a firewall change, or null while the form is not complete. Turning it on or off needs no port. */
export function firewallRequest(v: FirewallValues): SystemChangeRequest | null {
  const base = { kind: "firewall" as const, firewall_action: v.action, firewall_backend: v.backend || undefined, allow_netboot: v.allowNetboot || undefined };
  if (v.action === "enable" || v.action === "disable") return base;
  const port = v.port.trim().replace("-", ":");
  if (!PORT_PATTERN.test(port)) return null;
  return { ...base, firewall_port: port, firewall_protocol: v.protocol, firewall_source: v.source.trim() || undefined };
}

/**
 * What the page may change on a node: only ufw, firewalld or nftables, and only ever the one the node is
 * using. A node with ufw installed but off reports no tool; ufw is then what Turn on switches on. Rules
 * can be added only to a firewall that is running, and only ufw can be turned on or off from here.
 */
export interface FirewallScope { tool?: "ufw" | "firewalld" | "nftables"; verbs: FirewallVerb[]; message?: string }

export function firewallScope(data: Pick<FirewallResponse, "backend" | "active" | "installed">): FirewallScope {
  const b = data.backend;
  if (b === "ufw") return { tool: "ufw", verbs: ["allow", "deny", "remove", data.active ? "disable" : "enable"] };
  if (b === "firewalld" || b === "nftables") return { tool: b, verbs: ["allow", "deny", "remove"] };
  if (b === "none" && (data.installed ?? []).includes("ufw")) {
    return { tool: "ufw", verbs: ["enable"], message: "ufw is installed and off. Turning it on keeps SSH and this node's agent reachable." };
  }
  const what = b === "none" ? "This node has no firewall tool to change." : `This node's rules come from ${b}, which this page cannot change.`;
  return { verbs: [], message: `${what} The page can change ufw, firewalld and nftables.` };
}

const VERB_LABEL: Record<FirewallVerb, string> = { allow: "Allow", deny: "Block", remove: "Remove a rule", enable: "Turn on", disable: "Turn off" };

/**
 * Change the firewall the node already uses (this never installs or switches one). The node checks the
 * resulting rules first and refuses anything that would cut it off; what it always keeps open is listed. It
 * puts the old rules back by itself unless it answers on a new connection afterwards.
 */
export function FirewallControls({ nodeId, data, inv }: { nodeId: number; data: FirewallResponse; inv: SystemInventory }) {
  const scope = firewallScope(data);
  const [chosen, setAction] = useState<FirewallVerb | null>(null);
  const action: FirewallVerb = chosen && scope.verbs.includes(chosen) ? chosen : scope.verbs[0] ?? "allow";
  const [port, setPort] = useState("");
  const [protocol, setProtocol] = useState<"tcp" | "udp">("tcp");
  const [source, setSource] = useState("");
  const [allowNetboot, setAllowNetboot] = useState(false);
  const plan = usePlanSystemChange(nodeId);
  const apply = useApplySystemChange(nodeId);
  const req = scope.tool ? firewallRequest({ action, port, protocol, source, backend: scope.tool, allowNetboot }) : null;
  const reset = () => { plan.reset(); apply.reset(); };
  const untick = () => setAllowNetboot(false); // a tick belongs to the change in front of the person
  const needsPort = action !== "enable" && action !== "disable";
  const field = "rounded-lg border border-slate-600 bg-slate-950/80 px-3 py-1.5";
  if (!scope.tool) return <Card title="Change the firewall"><p className="text-sm text-slate-300" role="status">{scope.message}</p></Card>;
  return (
    <Card title="Change the firewall">
      <div className="flex flex-wrap gap-2 text-sm" role="tablist" aria-label="What to do">
        {scope.verbs.map((v) => <Button key={v} variant={action === v ? "default" : "outline"} onClick={() => { setAction(v); untick(); reset(); }}>{VERB_LABEL[v]}</Button>)}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        {needsPort && <>
          <input aria-label="Port" placeholder="8080 or 8000:8100" value={port} onChange={(e) => { setPort(e.target.value); untick(); reset(); }} className={clsx(field, "w-44 placeholder:text-slate-500")} />
          <select aria-label="Protocol" value={protocol} onChange={(e) => { setProtocol(e.target.value as "tcp" | "udp"); untick(); reset(); }} className={field}>
            <option value="tcp">TCP</option><option value="udp">UDP</option>
          </select>
          <input aria-label="Only from" placeholder="only from (optional), 192.168.1.0/24" value={source} onChange={(e) => { setSource(e.target.value); untick(); reset(); }} className={clsx(field, "min-w-48 flex-1 placeholder:text-slate-500")} />
        </>}
        <Button disabled={!req || plan.isPending || apply.isPending} onClick={() => req && plan.mutate(req)}>Review</Button>
      </div>
      <p className="mt-2 text-xs text-slate-500">{scope.message ?? `Uses ${scope.tool}.`} It is never changed to another tool.</p>
      {inv.netboot && (
        <label className="mt-2 flex items-center gap-2 text-sm text-amber-300">
          <input type="checkbox" checked={allowNetboot} onChange={(e) => { setAllowNetboot(e.target.checked); reset(); }} />
          This node boots from the network ({inv.netboot_reason}). I understand a firewall change can cut it off from its boot disk.
        </label>
      )}
      <LatestChange nodeId={nodeId} />
      {plan.error && <PlanError error={plan.error} />}
      {plan.data && <ChangePlan plan={plan.data} busy={apply.isPending} onApply={() => { if (req) { apply.mutate(req); untick(); } }} />}
      <ChangeOutcome result={apply.data} error={apply.error} />
    </Card>
  );
}

const POLICY_LABEL: Record<string, string> = { allow: "allows", deny: "blocks" };

/** Green only when both IPv4 and IPv6 deny incoming traffic by default; everything else says why not. */
export function firewallBadge(data: FirewallResponse): { status: string; label: string } {
  switch (data.verdict) {
    case "protected": return { status: "ready", label: `Protected (${data.backend})` };
    case "partly": return { status: "degraded", label: "Only partly protected" };
    case "unknown": return { status: "degraded", label: "Could not tell" };
    default: return { status: "failed", label: data.backend === "none" ? "No firewall" : "Not protected" };
  }
}

const FAMILY_LABEL: Record<string, string> = { ipv4: "IPv4", ipv6: "IPv6" };
const FAMILY_STATE: Record<string, { status: string; label: string }> = {
  protected: { status: "ready", label: "denied by default" },
  open: { status: "failed", label: "open" },
  not_loaded: { status: "failed", label: "no firewall loaded" },
  unknown: { status: "degraded", label: "could not tell" },
};

export function FirewallView({ data }: { data: FirewallResponse }) {
  const rules = data.rules ?? [];
  const listening = data.listening ?? [];
  const exposed = data.exposed ?? [];
  const badge = firewallBadge(data);
  return (
    <div className="space-y-4">
      <Card title="Firewall">
        <p className="text-sm">
          <StatusBadge status={badge.status} label={badge.label} />
          {data.default_incoming && <span className="ml-3 text-slate-300">Incoming traffic is {data.default_incoming === "deny" ? "blocked" : "allowed"} unless a rule says otherwise.</span>}
          {data.default_outgoing && <span className="ml-3 text-slate-400">Outgoing {POLICY_LABEL[data.default_outgoing] ?? data.default_outgoing}.</span>}
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {(data.families ?? []).map((f) => {
            const st = FAMILY_STATE[f.state] ?? FAMILY_STATE.unknown;
            return (
              <div key={f.family} className="rounded border border-slate-700 p-2 text-sm">
                <div><span className="font-medium">{FAMILY_LABEL[f.family] ?? f.family}</span> <StatusBadge status={st.status} label={st.label} /></div>
                {f.detail && <p className="mt-1 text-xs text-slate-400">{f.detail}</p>}
                {(f.layers ?? []).map((l) => <p key={l} className="font-mono text-xs text-slate-500">{l}</p>)}
              </div>
            );
          })}
        </div>
        {(data.installed?.length ?? 0) > 0 && <p className="mt-2 text-xs text-slate-500">Found on the node: {data.installed!.join(", ")}</p>}
        {(data.warnings ?? []).map((w) => <p key={w} className="mt-2 text-sm text-amber-300">{w}</p>)}
        {rules.length === 0 ? <Empty>{data.backend === "none" ? "Nothing to list." : "No rules of your own."}</Empty> : (
          <DataTable rows={rules} rowKey={(r) => `${r.family}-${r.zone}-${r.action}-${r.port}-${r.protocol}-${r.source}-${r.text}`} columns={[
            { header: "Action", cell: (r) => <StatusBadge status={r.action === "allow" ? "ready" : "failed"} label={r.action} /> },
            { header: "Port", cell: (r) => <span className="font-mono">{r.port || "any"}</span> },
            { header: "Protocol", cell: (r) => r.protocol || "any" },
            { header: "From", cell: (r) => r.source || "anywhere" },
            { header: "Family", cell: (r) => (r.family === "both" ? "IPv4 and IPv6" : FAMILY_LABEL[r.family ?? ""] ?? "–") },
            { header: "Zone", cell: (r) => r.zone || "–" },
          ]} />
        )}
        {(data.hidden_rules ?? 0) > 0 && <p className="mt-2 text-xs text-slate-500">{data.hidden_rules} more rules in other chains are not shown.</p>}
        {data.truncated && <p className="mt-2 text-xs text-slate-500">The list was cut short.</p>}
      </Card>
      {exposed.length > 0 && (
        <Card title="Published past the firewall">
          <p className="mb-2 text-xs text-slate-400">Docker and Kubernetes forward these ports before the rules above are checked, so a rule there does not close them.</p>
          <DataTable rows={exposed} rowKey={(x) => `${x.via}-${x.family}-${x.protocol}-${x.port}-${x.bind}-${x.target}`} columns={[
            { header: "Port", cell: (x) => <span className="font-mono">{x.port}</span> },
            { header: "Protocol", cell: (x) => x.protocol },
            { header: "Goes to", cell: (x) => x.target || "–" },
            { header: "Reachable from", cell: (x) => x.source || "anywhere" },
            { header: "On address", cell: (x) => x.bind || "all addresses" },
            { header: "By", cell: (x) => x.via || "–" },
          ]} />
        </Card>
      )}
      <Card title="Listening on this node">
        {listening.length === 0 ? <Empty>Nothing reported.</Empty> : (
          <DataTable rows={listening} rowKey={(l) => `${l.protocol}-${l.address}-${l.port}`} columns={[
            { header: "Port", cell: (l) => <span className="font-mono">{l.port}</span> },
            { header: "Protocol", cell: (l) => l.protocol },
            { header: "Address", cell: (l) => <span className="font-mono">{l.address}</span> },
            { header: "Program", cell: (l) => l.process || "–" },
          ]} />
        )}
      </Card>
    </div>
  );
}


/** How the node's SSH server is set up and who can log in. Read only. Keys are shown as fingerprints. */
export function SSHCard({ nodeId }: { nodeId: number }) {
  const q = useSSH(nodeId);
  if (q.isLoading) return <Card title="SSH"><Empty>Reading the SSH setup…</Empty></Card>;
  if (isAgentTooOld(q.error)) return <AgentTooOld />;
  if (q.error || !q.data) return <Card title="SSH"><ErrorState error={q.error ?? new Error("No answer")} /></Card>;
  return (
    <div className="space-y-4">
      <SSHView data={q.data} />
      {q.data.installed && <SSHControls nodeId={nodeId} data={q.data} />}
      {q.data.installed && <SSHKeys nodeId={nodeId} users={q.data.users ?? []} />}
      {q.data.installed && (q.data.ports?.length ?? 0) > 1 && <CloseOldSSHPort nodeId={nodeId} ports={q.data.ports!} />}
    </div>
  );
}

/** Stops sshd listening on all but one port. Its own change, made after a login on the kept port from a new connection worked. */
export function closeOldPortRequest(keep: number | null): SystemChangeRequest | null {
  if (keep === null || !Number.isInteger(keep) || keep < 1 || keep > 65535) return null;
  return { kind: "ssh", ssh_action: "close_old_ports", ssh_port: String(keep) };
}

export function CloseOldSSHPort({ nodeId, ports }: { nodeId: number; ports: number[] }) {
  const [keep, setKeep] = useState<number | null>(null);
  const plan = usePlanSystemChange(nodeId);
  const apply = useApplySystemChange(nodeId);
  const req = closeOldPortRequest(keep);
  const reset = () => { plan.reset(); apply.reset(); };
  return (
    <Card title="Close the old SSH port">
      <p className="text-sm text-slate-300">sshd listens on port {ports.join(" and ")}. After you have logged in on the port you want to keep, from a new connection, close the others. Open sessions stay connected. The node refuses while its firewall does not let the kept port in, or while every open session is on a port that would close; the reason is shown when you review.</p>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <select aria-label="Port to keep" value={keep ?? ""} onChange={(e) => { setKeep(e.target.value ? Number(e.target.value) : null); reset(); }} className="rounded-lg border border-slate-600 bg-slate-950/80 px-3 py-1.5">
          <option value="">Choose the port to keep</option>
          {ports.map((p) => <option key={p} value={p}>Keep {p}</option>)}
        </select>
        <Button disabled={!req || plan.isPending || apply.isPending} onClick={() => req && plan.mutate(req)}>Review</Button>
      </div>
      {plan.error && <PlanError error={plan.error} />}
      {plan.data && <ChangePlan plan={plan.data} busy={apply.isPending} onApply={() => req && apply.mutate(req)} />}
      <ChangeOutcome result={apply.data} error={apply.error} />
    </Card>
  );
}

const PUBLIC_KEY_TYPES = /^(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp(256|384|521)|sk-ssh-ed25519@openssh\.com|sk-ecdsa-sha2-nistp256@openssh\.com) [A-Za-z0-9+/=]+( .*)?$/;

/** A request to add one public key, or null when the text is not exactly one public key line. A private key is never sent. */
export function addKeyRequest(user: string, key: string): SystemChangeRequest | null {
  const k = key.trim();
  if (!user || !k || k.length > 8192 || /[\r\n]/.test(k) || !PUBLIC_KEY_TYPES.test(k)) return null;
  return { kind: "ssh", ssh_action: "add_key", ssh_user: user, ssh_key: k };
}

export function removeKeyRequest(user: string, fingerprint: string): SystemChangeRequest | null {
  if (!user || !/^SHA256:[A-Za-z0-9+/]{43}$/.test(fingerprint)) return null;
  return { kind: "ssh", ssh_action: "remove_key", ssh_user: user, ssh_fingerprint: fingerprint };
}

/** What is wrong with the pasted text, without repeating it (it may be a private key). */
export function keyTextProblem(key: string): string {
  const k = key.trim();
  if (!k) return "";
  if (/PRIVATE KEY/.test(k)) return "That looks like a private key. Paste the public key (the .pub file) only.";
  if (/[\r\n]/.test(k)) return "Paste one key on one line.";
  if (!PUBLIC_KEY_TYPES.test(k)) return "That is not a public key line (it should start with ssh-ed25519, ssh-rsa or ecdsa-sha2-…).";
  return "";
}

/**
 * Add or remove a public key for an account that can log in. The node refuses a key with options, a private key,
 * a short RSA key, and the removal of the last key that lets a user with sudo in. Keys are shown by fingerprint.
 * Each change must be confirmed from a new connection or it is put back.
 */
export function SSHKeys({ nodeId, users }: { nodeId: number; users: SSHUser[] }) {
  const accounts = users.filter((u) => u.can_login);
  const [user, setUser] = useState("");
  const [key, setKey] = useState("");
  const [removal, setRemoval] = useState<{ user: string; fp: string } | null>(null);
  const plan = usePlanSystemChange(nodeId);
  const apply = useApplySystemChange(nodeId);
  const reset = () => { plan.reset(); apply.reset(); };
  const req = removal ? removeKeyRequest(removal.user, removal.fp) : addKeyRequest(user, key);
  const problem = keyTextProblem(key);
  const field = "rounded-lg border border-slate-600 bg-slate-950/80 px-3 py-1.5";
  return (
    <Card title="SSH keys">
      {accounts.length === 0 ? <Empty>No accounts with a login shell.</Empty> : (
        <ul className="space-y-3 text-sm">
          {accounts.map((u) => (
            <li key={u.name}>
              <span className="font-medium">{u.name}</span>
              {(u.keys?.length ?? 0) === 0 ? <span className="ml-2 text-slate-500">no keys</span> : (
                <ul className="mt-1 space-y-1">
                  {u.keys!.map((k) => (
                    <li key={`${k.file}-${k.line}-${k.fingerprint}`} className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono">{k.fingerprint}</span>
                      <span className="text-slate-400">{k.type}{k.comment ? ` · ${k.comment}` : ""}</span>
                      {k.restrictions && <span className="text-amber-300">({k.restrictions})</span>}
                      <Button variant="outline" aria-label={`Remove key ${k.fingerprint} from ${u.name}`} disabled={plan.isPending || apply.isPending} onClick={() => { setRemoval({ user: u.name, fp: k.fingerprint }); reset(); plan.mutate(removeKeyRequest(u.name, k.fingerprint)!); }}>Remove</Button>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 space-y-2 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Account" value={user} onChange={(e) => { setUser(e.target.value); setRemoval(null); reset(); }} className={field}>
            <option value="">Add a key for…</option>
            {accounts.map((u) => <option key={u.name} value={u.name}>{u.name}</option>)}
          </select>
        </div>
        <textarea aria-label="Public key" rows={3} spellCheck={false} placeholder="ssh-ed25519 AAAA… name@laptop" value={key} onChange={(e) => { setKey(e.target.value); setRemoval(null); reset(); }} className={clsx(field, "block w-full font-mono text-xs placeholder:text-slate-500")} />
        {problem && <p className="text-xs text-amber-300" role="alert">{problem}</p>}
        <p className="text-xs text-slate-500">Paste the public key only, never the private one. Keys with options or short RSA keys are refused.</p>
        <Button disabled={!addKeyRequest(user, key) || plan.isPending || apply.isPending} onClick={() => { setRemoval(null); plan.mutate(addKeyRequest(user, key)!); }}>Review</Button>
      </div>
      {plan.error && <PlanError error={plan.error} />}
      {plan.data && <ChangePlan plan={plan.data} busy={apply.isPending} onApply={() => req && apply.mutate(req)} />}
      <ChangeOutcome result={apply.data} error={apply.error} />
    </Card>
  );
}

export interface SSHValues { password: "" | "yes" | "no"; root: "" | "no" | "prohibit-password"; port: string }

/** What to send for an SSH change, or null when nothing is chosen or the port is not a number from 1 to 65535. */
export function sshRequest(v: SSHValues): SystemChangeRequest | null {
  const port = v.port.trim();
  if (port !== "" && !(/^\d{1,5}$/.test(port) && Number(port) >= 1 && Number(port) <= 65535)) return null;
  if (!v.password && !v.root && !port) return null;
  const req: SystemChangeRequest = { kind: "ssh", ssh_action: "set" };
  if (v.password) req.ssh_password_auth = v.password;
  if (v.root) req.ssh_root_login = v.root;
  if (port) req.ssh_port = port;
  return req;
}

/**
 * Change password login, root login or the port, in one file of the node's own (your own configuration is not
 * edited). The node refuses anything that could leave nobody able to log in, tests the file with sshd before it
 * loads it, keeps open sessions, and puts everything back by itself unless it answers on a new connection.
 */
export function SSHControls({ nodeId, data }: { nodeId: number; data: SSHResponse }) {
  const [password, setPassword] = useState<SSHValues["password"]>("");
  const [root, setRoot] = useState<SSHValues["root"]>("");
  const [port, setPort] = useState("");
  const plan = usePlanSystemChange(nodeId);
  const apply = useApplySystemChange(nodeId);
  const req = sshRequest({ password, root, port });
  const reset = () => { plan.reset(); apply.reset(); };
  const field = "rounded-lg border border-slate-600 bg-slate-950/80 px-3 py-1.5";
  const current = (name: string) => (data.settings ?? []).find((s) => s.name === name)?.value ?? "unknown";
  return (
    <Card title="Change SSH settings">
      <div className="grid gap-3 text-sm sm:grid-cols-3">
        <label className="block">Password login <span className="text-slate-500">(now {current("passwordauthentication")})</span>
          <select aria-label="Password login" value={password} onChange={(e) => { setPassword(e.target.value as SSHValues["password"]); reset(); }} className={clsx(field, "mt-1 block w-full")}>
            <option value="">Leave as it is</option><option value="no">Turn off (keys only)</option><option value="yes">Allow</option>
          </select>
        </label>
        <label className="block">Root login <span className="text-slate-500">(now {current("permitrootlogin")})</span>
          <select aria-label="Root login" value={root} onChange={(e) => { setRoot(e.target.value as SSHValues["root"]); reset(); }} className={clsx(field, "mt-1 block w-full")}>
            <option value="">Leave as it is</option><option value="no">Never</option><option value="prohibit-password">Only with a key</option>
          </select>
        </label>
        <label className="block">Port <span className="text-slate-500">(now {(data.ports ?? []).join(", ") || "unknown"})</span>
          <input aria-label="Port" inputMode="numeric" placeholder="leave empty to keep" value={port} onChange={(e) => { setPort(e.target.value); reset(); }} className={clsx(field, "mt-1 block w-full placeholder:text-slate-500")} />
        </label>
      </div>
      <div className="mt-3"><Button disabled={!req || plan.isPending || apply.isPending} onClick={() => req && plan.mutate(req)}>Review</Button></div>
      <p className="mt-2 text-xs text-slate-500">Open sessions stay connected. A new port is opened in the node's firewall first, and the old port stays open until you close it as its own change.</p>
      <LatestChange nodeId={nodeId} />
      {plan.error && <PlanError error={plan.error} />}
      {plan.data && <ChangePlan plan={plan.data} busy={apply.isPending} onApply={() => req && apply.mutate(req)} />}
      <ChangeOutcome result={apply.data} error={apply.error} />
    </Card>
  );
}

/**
 * Whether a person could log in: a login shell, let in by the allow and deny lists, and a key or a password.
 * It says "could not tell" when sshd did not answer for the account, and never "cannot log in" when keys or
 * certificates may also come from somewhere that is not listed.
 */
export function sshLoginHow(u: SSHUser, otherSources = false): string {
  if (!u.can_login) return "no login shell";
  if (!u.answered) return "could not tell (sshd did not say what it does)";
  if (!u.allowed) return u.root_login === "no" ? "root login is off" : "not let in by sshd's allow and deny lists";
  const how: string[] = [];
  if ((u.keys?.length ?? 0) > 0 && u.pubkey_auth !== "no") how.push(`${u.keys!.length} key${u.keys!.length === 1 ? "" : "s"}`);
  if (u.password_auth === "yes") how.push("password");
  if (how.length === 0) return otherSources ? "no key listed here" : "cannot log in (no key, no password)";
  return how.join(" and ") + (u.address_dependent ? " (differs by address)" : "");
}

export function SSHView({ data }: { data: SSHResponse }) {
  if (!data.installed) return <Card title="SSH"><Empty>No SSH server is installed on this node.</Empty></Card>;
  const users = data.users ?? [];
  const settings = data.settings ?? [];
  return (
    <div className="space-y-4">
      <Card title="SSH server">
        <p className="text-sm">
          <StatusBadge status={data.service_state === "active" || (data.ports?.length ?? 0) > 0 ? "ready" : "degraded"} label={data.service ? `${data.service} ${data.service_state ?? ""}`.trim() : "running state unknown"} />
          {(data.ports?.length ?? 0) > 0 && <span className="ml-3 text-slate-300">Listening on port {data.ports!.join(", ")}.</span>}
          {(data.sessions ?? 0) > 0 && <span className="ml-3 text-slate-400">{data.sessions} open session{data.sessions === 1 ? "" : "s"}.</span>}
          {data.socket_activated && <span className="ml-3 text-amber-300">The port belongs to ssh.socket.</span>}
        </p>
        {!data.config_valid && data.config_error && <p className="mt-2 text-sm text-rose-300" role="alert">sshd does not accept its configuration: {data.config_error}</p>}
        {(data.warnings ?? []).map((w) => <p key={w} className="mt-2 text-sm text-amber-300">{w}</p>)}
        {!data.settings_known && <p className="mt-2 text-xs text-slate-500">sshd would not say what it does, so these settings come from its files and may be out of date.</p>}
        {(data.config_files?.length ?? 0) > 0 && <p className="mt-2 text-xs text-slate-500">Read, in order: {data.config_files!.join(", ")}</p>}
      </Card>
      <Card title="Settings">
        {settings.length === 0 ? <Empty>Nothing reported.</Empty> : (
          <DataTable rows={settings} rowKey={(s) => s.name} columns={[
            { header: "Setting", cell: (s) => <span className="font-mono">{s.name}</span> },
            { header: "Value", cell: (s) => <span className="font-mono">{s.value || "–"}</span> },
            { header: "Set by", cell: (s) => <span className="text-slate-400">{s.source || "–"}{s.note && <span className="block text-xs text-amber-300">{s.note}</span>}</span> },
          ]} />
        )}
      </Card>
      <Card title="Who can log in">
        {(data.other_login_sources?.length ?? 0) > 0 && (
          <p className="mb-2 text-sm text-amber-300" role="alert">Keys or certificates may also come from {data.other_login_sources!.join("; ")}, so the key list is not everything that lets people in.</p>
        )}
        {data.match_blocks && <p className="mb-2 text-xs text-slate-400">This is what sshd does for a connection from the node itself. A Match rule for some addresses can change it.</p>}
        {users.length === 0 ? <Empty>No accounts with a login shell.</Empty> : (
          <DataTable rows={users} rowKey={(u) => u.name} columns={[
            { header: "Account", cell: (u) => <span>{u.name}{u.sudo && <span className="ml-2 text-xs text-slate-400">can use sudo</span>}</span> },
            { header: "Can log in with", cell: (u) => sshLoginHow(u, (data.other_login_sources?.length ?? 0) > 0) },
            { header: "Keys", cell: (u) => (u.keys?.length ?? 0) === 0 ? "–" : (
              <ul className="space-y-1">{u.keys!.map((k) => (
                <li key={`${k.file}-${k.line}-${k.fingerprint}`} className="text-xs">
                  <span className="font-mono">{k.fingerprint}</span> <span className="text-slate-400">{k.type}{k.comment ? ` · ${k.comment}` : ""}</span>
                  {k.restrictions && <span className="ml-1 text-amber-300">({k.restrictions})</span>}
                </li>))}</ul>
            ) },
            { header: "Notes", cell: (u) => (u.warnings?.length ?? 0) === 0 ? "–" : <ul className="text-xs text-amber-300">{u.warnings!.map((w) => <li key={w}>{w}</li>)}</ul> },
          ]} />
        )}
        {data.truncated && <p className="mt-2 text-xs text-slate-500">The list was cut short.</p>}
      </Card>
      {(data.host_keys?.length ?? 0) > 0 && (
        <Card title="Host keys">
          <p className="mb-2 text-xs text-slate-400">What a person sees when they first connect. Compare them before saying yes.</p>
          <DataTable rows={data.host_keys!} rowKey={(h) => h.fingerprint} columns={[
            { header: "Type", cell: (h) => h.type },
            { header: "Fingerprint", cell: (h) => <span className="font-mono text-xs">{h.fingerprint}</span> },
          ]} />
        </Card>
      )}
    </div>
  );
}


/** The node's security posture. Read only; things that could not be read say so instead of looking fine. */
export function SecurityCard({ nodeId }: { nodeId: number }) {
  const q = useSecurity(nodeId);
  if (q.isLoading) return <Card title="Security"><Empty>Reading the security settings…</Empty></Card>;
  if (isAgentTooOld(q.error)) return <AgentTooOld />;
  if (q.error || !q.data) return <Card title="Security"><ErrorState error={q.error ?? new Error("No answer")} /></Card>;
  return (
    <div className="space-y-4">
      <SecurityView data={q.data} />
      <AutoUpdatesControl nodeId={nodeId} data={q.data.auto_updates} />
      <Fail2banControls nodeId={nodeId} data={q.data.fail2ban} />
    </div>
  );
}

/** In words, what a run of the node's own update tool will install. The node reports it; nothing is assumed. */
export function updateScopeText(au?: SecurityResponse["auto_updates"]): string {
  if (!au?.installed) return "";
  switch (au.installs) {
    case "security":
      return "A run installs security updates only.";
    case "all":
      return "A run installs every available update, not only security ones. To limit it to security updates, set upgrade_type = security in /etc/dnf/automatic.conf.";
    case "listed":
      return `A run installs updates from the origins apt is set to allow (${(au.origins ?? []).join(", ")}). That is set in /etc/apt/apt.conf.d/50unattended-upgrades and is not always security only.`;
    default:
      return "The node could not say which updates a run installs.";
  }
}

/** What to send to turn automatic security updates on or off. */
export function autoUpdatesRequest(on: boolean): SystemChangeRequest {
  return { kind: "security", security_action: "auto_updates", security_enabled: on ? "yes" : "no" };
}

/**
 * Turn automatic security updates on or off. The node refuses when no update tool is installed (install it from the
 * Updates section first) and puts the change back by itself unless it is confirmed.
 */
export function AutoUpdatesControl({ nodeId, data }: { nodeId: number; data?: SecurityResponse["auto_updates"] }) {
  const plan = usePlanSystemChange(nodeId);
  const apply = useApplySystemChange(nodeId);
  const [want, setWant] = useState<boolean | null>(null);
  const known = data?.known && data.installed;
  const req = want === null ? null : autoUpdatesRequest(want);
  const start = (on: boolean) => { setWant(on); apply.reset(); plan.mutate(autoUpdatesRequest(on)); };
  return (
    <Card title="Automatic updates">
      <p className="text-sm text-slate-300">
        {known ? <>Now <strong>{data?.enabled ? "on" : "off"}</strong> ({data?.tool}).</> : data?.installed ? "The node could not say whether they are on." : "No automatic update tool is installed on this node. Install unattended-upgrades or dnf-automatic from the Updates section first."}
      </p>
      {updateScopeText(data) && <p className="mt-2 text-sm text-slate-300" data-testid="update-scope">{updateScopeText(data)}</p>}
      {known && (
        <div className="mt-3 flex gap-2">
          <Button disabled={plan.isPending || apply.isPending || data?.enabled === true} onClick={() => start(true)}>Turn on</Button>
          <Button variant="outline" disabled={plan.isPending || apply.isPending || !data?.enabled} onClick={() => start(false)}>Turn off</Button>
        </div>
      )}
      {plan.error && <PlanError error={plan.error} />}
      {plan.data && <ChangePlan plan={plan.data} busy={apply.isPending} onApply={() => req && apply.mutate(req)} />}
      <ChangeOutcome result={apply.data} error={apply.error} />
    </Card>
  );
}

const accountStateText: Record<string, string> = { ok: "password set", empty_password: "empty password", locked: "locked", expired: "expired", unknown: "could not tell" };

export function SecurityView({ data }: { data: SecurityResponse }) {
  const au = data.auto_updates;
  const f2b = data.fail2ban;
  const mac = data.mac;
  const logins = data.logins;
  const accounts = data.accounts ?? [];
  const rules = data.sudo_rules ?? [];
  return (
    <div className="space-y-4">
      {(data.warnings?.length ?? 0) > 0 && (
        <Card title="Needs attention">
          <ul className="list-disc space-y-1 pl-5 text-sm text-amber-300" role="alert">{data.warnings!.map((w) => <li key={w}>{w}</li>)}</ul>
        </Card>
      )}
      <Card title="Protection">
        <ul className="space-y-2 text-sm">
          <li>
            <span className="text-slate-400">Automatic security updates:</span>{" "}
            {!au ? "could not tell" : au.installed ? <><StatusBadge status={au.enabled ? "ready" : "degraded"} label={`${au.tool} ${au.enabled ? "on" : au.known ? "off" : "could not tell"}`} /> <span className="text-slate-400">{au.detail}</span></> : <span className="text-amber-300">{au.known ? "none installed" : "could not tell"}</span>}
          </li>
          <li>
            <span className="text-slate-400">Blocking repeated failed logins:</span>{" "}
            {!f2b ? "could not tell" : f2b.installed ? (
              <>
                <StatusBadge status={f2b.active ? "ready" : "degraded"} label={f2b.active ? "fail2ban running" : f2b.known ? "fail2ban not running" : "fail2ban: could not tell"} />{" "}
                <span className="text-slate-400">{f2b.detail}</span>
                {(f2b.jails?.length ?? 0) > 0 && <ul className="mt-1 text-xs text-slate-400">{f2b.jails!.map((j) => <li key={j.name}>{j.name}: {j.currently_banned ?? 0} banned now, {j.total_banned ?? 0} in total</li>)}</ul>}
              </>
            ) : <span className={f2b.other_tool ? "text-slate-300" : "text-amber-300"}>{f2b.other_tool ? `${f2b.other_tool} is installed (not looked into)` : "fail2ban is not installed"}</span>}
          </li>
          <li>
            <span className="text-slate-400">Mandatory access control:</span>{" "}
            {!mac ? "could not tell" : mac.system === "none" ? <span className="text-amber-300">none active</span> : (
              <><StatusBadge status={mac.mode === "enforcing" || mac.mode === "enabled" ? "ready" : "degraded"} label={`${mac.system === "selinux" ? "SELinux" : "AppArmor"} ${mac.mode ?? ""}`.trim()} />{" "}
                {mac.system === "apparmor" && <span className="text-slate-400">{mac.profiles_enforce ?? 0} profiles enforcing, {mac.profiles_complain ?? 0} only complaining</span>}
                {mac.detail && <span className="text-slate-400"> {mac.detail}</span>}</>
            )}
          </li>
        </ul>
      </Card>
      <Card title="Failed SSH logins">
        {!logins?.known ? <Empty>{logins?.detail || "Could not read the log."}</Empty> : (logins.total ?? 0) === 0 ? <Empty>None in the last {logins.window}.</Empty> : (
          <>
            <p className="mb-2 text-sm">{logins.total} in the last {logins.window}. Most frequent:</p>
            <DataTable rows={logins.top ?? []} rowKey={(l) => `${l.user}@${l.source}`} columns={[
              { header: "Account tried", cell: (l) => <span className="font-mono">{l.user || "(empty)"}</span> },
              { header: "From", cell: (l) => <span className="font-mono">{l.source}</span> },
              { header: "Times", cell: (l) => l.count ?? 0 },
              { header: "Last", cell: (l) => <span className="text-slate-400">{l.last || "–"}</span> },
            ]} />
          </>
        )}
      </Card>
      <Card title="Accounts that can log in">
        {!data.accounts_known ? <Empty>Could not read the password file (it needs root), so the state of passwords is unknown.</Empty> : accounts.length === 0 ? <Empty>None.</Empty> : (
          <DataTable rows={accounts} rowKey={(a) => a.name} columns={[
            { header: "Account", cell: (a) => <span>{a.name}{a.uid === 0 && <span className="ml-2 text-xs text-amber-300">user id 0</span>}</span> },
            { header: "Password", cell: (a) => <span className={a.state === "empty_password" ? "text-rose-300" : a.state === "ok" ? "" : "text-slate-400"}>{accountStateText[a.state ?? "unknown"] ?? a.state}{a.never_expires && a.state === "ok" ? ", never expires" : ""}</span> },
            { header: "Sudo", cell: (a) => a.sudo ? "full root" : a.limited_sudo ? <span className="text-amber-300">limited, may still reach root</span> : "–" },
            { header: "Notes", cell: (a) => a.note ? <span className="text-xs text-amber-300">{a.note}</span> : "–" },
          ]} />
        )}
        {data.truncated && <p className="mt-2 text-xs text-slate-500">The list was cut short.</p>}
      </Card>
      <Card title="Sudo rules">
        {!data.sudo_known && <p className="mb-2 text-sm text-amber-300" role="alert">This list is incomplete: {data.sudo_detail || "sudoers could not be read"}.</p>}
        {rules.length === 0 ? <Empty>No rules read.</Empty> : (
          <DataTable rows={rules} rowKey={(r) => `${r.file}:${r.line}`} columns={[
            { header: "Who", cell: (r) => <span className="font-mono">{r.who}</span> },
            { header: "As", cell: (r) => <span className="font-mono text-xs">{r.run_as || "root"}</span> },
            { header: "Commands", cell: (r) => <span className="font-mono text-xs">{r.all_commands ? "ALL" : r.commands}</span> },
            { header: "Password", cell: (r) => r.nopasswd ? <span className="text-amber-300">not asked</span> : "asked" },
            { header: "Where", cell: (r) => <span className="text-xs text-slate-400">{r.file}:{r.line}</span> },
          ]} />
        )}
      </Card>
    </div>
  );
}

/** Whether the Reboot/Shut down button may be pressed: warnings are acknowledged, and a shutdown has the node's name typed exactly. */
export function powerReady(plan: PowerPlan, acknowledged: boolean, typed: string): boolean {
  if (plan.refused) return false;
  if (plan.warnings.length > 0 && !acknowledged) return false;
  if (plan.needs_hostname && (plan.hostname === "" || typed !== plan.hostname)) return false;
  return true;
}

/** The request for what the person read: the acknowledgement and the typed name go with the plan's digest, so a plan that changed is refused. */
export function powerRequest(plan: PowerPlan, ack: boolean, typed: string): PowerRequest {
  return { action: plan.action, acknowledge: ack, plan_digest: plan.digest, ...(plan.needs_hostname ? { confirm_hostname: typed } : {}), ...(plan.trial ? { trial: true } : {}) };
}

const POWER_WORDS: Record<PowerState["state"], string> = {
  waiting: "Waiting for the node", back: "The node is back", off: "The node is off",
  not_back: "The node did not come back", still_running: "The node is still running",
};

/** How the latest reboot or shutdown ended, in words. */
export function PowerProgress({ state }: { state: PowerState }) {
  const ok = state.state === "back" || state.state === "off";
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 text-sm" role="status">
      <StatusBadge status={ok ? "active" : state.state === "waiting" ? "pending" : "degraded"} label={POWER_WORDS[state.state]} />
      <span className="text-slate-300">{state.action === "shutdown" ? "Shut down" : "Reboot"} asked {fmtTime(state.started_at)}{state.state === "waiting" ? `, ${state.seconds}s ago` : ""}.{state.detail ? ` ${state.detail}` : ""}</span>
    </div>
  );
}

/** What the person ticked and typed, for the plan with this digest. A plan with another digest starts empty: an old tick never covers it. */
export interface PowerInput { digest: string; ack: boolean; typed: string }
export function powerInputFor(saved: PowerInput | null, plan: PowerPlan): PowerInput {
  return saved && saved.digest === plan.digest ? saved : { digest: plan.digest, ack: false, typed: "" };
}

export function PowerPlanView({ plan, busy, onApply }: { plan: PowerPlan; busy?: boolean; onApply: (req: PowerRequest) => void }) {
  const [saved, setSaved] = useState<PowerInput | null>(null);
  const { ack, typed } = powerInputFor(saved, plan);
  const setAck = (v: boolean) => setSaved({ digest: plan.digest, ack: v, typed });
  const setTyped = (v: string) => setSaved({ digest: plan.digest, ack, typed: v });
  const verb = plan.action === "shutdown" ? "Shut down" : plan.trial ? "Reboot once to try the new line" : "Reboot";
  return (
    <div className="mt-3 space-y-2 rounded-lg border border-slate-600 bg-slate-950/60 p-3 text-sm" role="group" aria-label={`Review the ${plan.action}`}>
      {plan.refused && <p className="text-rose-300">{plan.refused}</p>}
      {plan.warnings.length > 0
        ? <><p className="text-slate-500">This node is running:</p><ul className="list-disc pl-5 text-amber-300">{plan.warnings.map((w) => <li key={w}>{w}</li>)}</ul></>
        : !plan.refused && <p className="text-slate-300">Nothing the node reports would be interrupted.</p>}
      {plan.action === "shutdown" && <p className={plan.comes_back === "yes" ? "text-slate-300" : "text-amber-300"}>{plan.comes_back_detail || (plan.comes_back === "yes" ? "The node starts again by itself." : "The node may not start again by itself.")}</p>}
      {!plan.refused && plan.warnings.length > 0 && (
        <label className="flex items-center gap-2 text-slate-200"><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />I know this will interrupt the above.</label>
      )}
      {!plan.refused && plan.needs_hostname && (
        <label className="block text-slate-200">Type the node&apos;s name ({plan.hostname || "unknown"}) to confirm
          <input aria-label="Node name" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off"
            className="mt-1 block w-full rounded-lg border border-slate-600 bg-slate-950/80 px-3 py-1.5" /></label>
      )}
      <Button disabled={busy || !powerReady(plan, ack, typed)}
        onClick={() => onApply(powerRequest(plan, ack, typed))}>{verb}</Button>
    </div>
  );
}

/** What the page says about another way to start, shown before a restart: the node may not come back on its own if "no" or not known. */
export function bootFallbackText(b?: BootFallbackInfo): { tone: "warn" | "ok" | "muted"; text: string } {
  const why = b?.reason ? ` (${b.reason})` : "";
  if (!b) return { tone: "muted", text: "This node's agent does not say whether it has another way to start, so it may not come back on its own if the normal start fails." };
  if (b.state === "yes") return { tone: "ok", text: `This node has another way to start if the normal start fails${b.fallbacks?.length ? `: ${b.fallbacks.join(", ")}` : ""}${why}.` };
  if (b.state === "no") return { tone: "warn", text: `This node has no other way to start. If the normal start fails it will not come back on its own${why}.` };
  return { tone: "muted", text: `Whether this node has another way to start cannot be told${why}. Treat it as unable to come back on its own if the normal start fails.` };
}

/** Reboot or shut down the node. Each is reviewed first, with what the node runs; the page then follows the node until it is back or off. */
export function PowerCard({ nodeId, fallback }: { nodeId: number; fallback?: BootFallbackInfo }) {
  const plan = usePlanPower(nodeId);
  const apply = useApplyPower(nodeId);
  const state = usePowerState(nodeId);
  const [action, setAction] = useState<"reboot" | "shutdown" | null>(null);
  const ask = (a: "reboot" | "shutdown") => { setAction(a); apply.reset(); plan.mutate(a); };
  const start = bootFallbackText(fallback);
  const startTone = start.tone === "warn" ? "text-amber-300" : start.tone === "ok" ? "text-emerald-300" : "text-slate-400";
  return (
    <Card title="Power">
      <p className="text-sm text-slate-300">Restart the node or switch it off. The page shows what the node is running first. A shutdown can leave a node that nobody can start remotely.</p>
      <p aria-label="Another way to start" className={`mt-2 text-sm ${startTone}`}>{start.text}</p>
      <div className="mt-3 flex gap-2">
        <Button disabled={plan.isPending || apply.isPending} onClick={() => ask("reboot")}>Reboot…</Button>
        <Button disabled={plan.isPending || apply.isPending} onClick={() => ask("shutdown")}>Shut down…</Button>
      </div>
      {plan.error && <PlanError error={plan.error} />}
      {plan.data && action === plan.data.action && !apply.isSuccess && (
        <PowerPlanView key={plan.data.action} plan={plan.data} busy={apply.isPending} onApply={(r) => apply.mutate(r)} />
      )}
      {apply.error && <ErrorState error={apply.error} />}
      {state.data && <PowerProgress state={state.data} />}
    </Card>
  );
}

/** Whole disks that can be offered for formatting. The node decides what is allowed; this only leaves out partitions and loop devices. */
export function formattableDisks(inv: SystemInventory): BlockDevice[] {
  return (inv.block_devices ?? []).filter((d) => d.path && d.type === "disk");
}

/** The disk the person is shown, in one line. */
export function diskLine(d: { name: string; model?: string; size_bytes?: number }): string {
  return [d.name, d.model, d.size_bytes ? fmtBytes(d.size_bytes) : ""].filter(Boolean).join(" · ");
}

export interface FormatInput { digest: string; typed: string }
/** What was typed is for the plan with this digest; another plan starts empty. */
export function formatInputFor(saved: FormatInput | null, plan: FormatPlan): FormatInput {
  return saved && saved.digest === plan.digest ? saved : { digest: plan.digest, typed: "" };
}

/** Whether the Format button may be pressed: nothing refuses it, and the disk's name is typed exactly. */
export function formatReady(plan: FormatPlan, typed: string): boolean {
  return plan.refusals.length === 0 && typed === plan.name && plan.name !== "";
}

/** The request for what the person read: the typed name, the serial and world-wide name they were shown and the plan's digest. */
export function formatRequest(plan: FormatPlan, typed: string): FormatRequest {
  return { device: plan.device, fstype: plan.fstype, label: plan.label || undefined, confirm_name: typed, serial: plan.serial, wwn: plan.wwn ?? "", plan_digest: plan.digest };
}

export function FormatPlanView({ plan, busy, onApply }: { plan: FormatPlan; busy?: boolean; onApply: (req: FormatRequest) => void }) {
  const [saved, setSaved] = useState<FormatInput | null>(null);
  const { typed } = formatInputFor(saved, plan);
  return (
    <div className="mt-3 space-y-2 rounded-lg border border-rose-500/50 bg-slate-950/60 p-3 text-sm" role="group" aria-label="Review the format">
      <p className="font-medium text-slate-100">{plan.device}: {plan.model || "unknown model"}, {fmtBytes(plan.size_bytes)}{plan.transport ? `, ${plan.transport}` : ""}</p>
      <p className="text-slate-300"><span className="text-slate-500">Serial number:</span> {plan.serial || "none reported"}{plan.wwn ? ` (wwn ${plan.wwn})` : ""}</p>
      {plan.identity_note && <p className="text-amber-300">{plan.identity_note}</p>}
      {plan.ids && plan.ids.length > 0 && (
        <div><p className="text-slate-500">Ids to compare with the disk you mean to erase:</p>
          <ul className="list-disc pl-5 font-mono text-xs text-slate-300">{plan.ids.map((i) => <li key={i}>{i}</li>)}</ul></div>
      )}
      <div><p className="text-slate-500">On the disk now, all of it erased:</p>
        <ul className="list-disc pl-5 text-slate-200">{plan.contents.map((c) => <li key={c}>{c}</li>)}</ul></div>
      {plan.refusals.length > 0 && (
        <div className="text-rose-300"><p>This disk is not formatted from here:</p>
          <ul className="list-disc pl-5">{plan.refusals.map((r) => <li key={r}>{r}</li>)}</ul></div>
      )}
      {plan.refusals.length === 0 && (
        <>
          <p className="text-amber-300">This erases the whole disk and makes one {plan.fstype} filesystem{plan.label ? ` called ${plan.label}` : ""}. It cannot be undone.</p>
          <label className="block text-slate-200">Type the disk&apos;s name ({plan.name}) to confirm
            <input aria-label="Disk name" value={typed} onChange={(e) => setSaved({ digest: plan.digest, typed: e.target.value })} autoComplete="off"
              className="mt-1 block w-full rounded-lg border border-slate-600 bg-slate-950/80 px-3 py-1.5" /></label>
          <Button variant="danger" disabled={busy || !formatReady(plan, typed)} onClick={() => onApply(formatRequest(plan, typed))}>Erase and format</Button>
        </>
      )}
    </div>
  );
}

/**
 * Erase a whole disk and put a new filesystem on it. The node reads the disk first and lists everything that would
 * be destroyed; a disk that is mounted, swap, holds the system or boot files, belongs to LVM, RAID or ZFS, is
 * listed in /etc/fstab, holds K3s data or is attached over the network is refused, with the reasons. Nothing can be
 * put back, so the name is typed and the serial number is checked again by the node right before it writes.
 */
export function FormatCard({ nodeId, inv }: { nodeId: number; inv: SystemInventory }) {
  const disks = formattableDisks(inv);
  const [device, setDevice] = useState("");
  const [fstype, setFstype] = useState("ext4");
  const [label, setLabel] = useState("");
  const plan = usePlanFormat(nodeId);
  const apply = useApplyFormat(nodeId);
  const reset = () => { plan.reset(); apply.reset(); };
  const field = "rounded-lg border border-slate-600 bg-slate-950/80 px-3 py-1.5";
  return (
    <Card title="Format a disk">
      <p className="text-sm text-slate-300">Erases a whole disk and makes a new filesystem on it. Everything on the disk is lost.</p>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <select aria-label="Disk to format" value={device} onChange={(e) => { setDevice(e.target.value); reset(); }} className={field}>
          <option value="">{disks.length ? "Choose a disk" : "No whole disks found"}</option>
          {disks.map((d) => <option key={d.path} value={d.path}>{diskLine(d)}</option>)}
        </select>
        <select aria-label="Filesystem" value={fstype} onChange={(e) => { setFstype(e.target.value); reset(); }} className={field}>
          {["ext4", "xfs", "btrfs"].map((f) => <option key={f} value={f}>{f}</option>)}
        </select>
        <input aria-label="Label" placeholder="label (optional)" maxLength={12} value={label} onChange={(e) => { setLabel(e.target.value); reset(); }} className={clsx(field, "w-40 placeholder:text-slate-500")} />
        <Button disabled={!device || plan.isPending || apply.isPending} onClick={() => { apply.reset(); plan.mutate({ device, fstype, label: label || undefined }); }}>Review</Button>
      </div>
      {plan.error && <PlanError error={plan.error} />}
      {plan.data && !apply.isSuccess && <FormatPlanView key={plan.data.digest} plan={plan.data} busy={apply.isPending} onApply={(r) => apply.mutate(r)} />}
      {apply.error && <ErrorState error={apply.error} />}
      {apply.data && (
        <p className="mt-3 text-sm text-emerald-300" role="status">{apply.data.device} now has a new {apply.data.fstype} filesystem{apply.data.label ? ` called ${apply.data.label}` : ""}. It is not mounted; use Mount a disk to use it.</p>
      )}
    </Card>
  );
}
