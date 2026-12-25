import { useState } from "react";
import { useApplyPartition, usePlanPartition, type PartitionPlan, type PartitionRequest, type StorageDiskInfo, type StoragePartitionInfo } from "@/api/hooks";
import { Button, ErrorState, fmtBytes } from "@/components/ui";
import { PlanError } from "./NodeSystem";

const MIB = 1024 * 1024;
const TYPES = ["linux", "swap", "data"] as const;

/** What the person is asking for, before the node has made a plan. */
export interface PartitionForm { action: "add" | "label" | "type" | "grow" | "movebackup" | "delete"; number?: number; gapStart?: number; sizeMiB: string; label: string; typeId: string }

const TYPE_IDS: Record<string, (typeof TYPES)[number]> = {
  "0fc63daf-8483-4772-8e79-3d69d8477de4": "linux", "83": "linux",
  "0657fd6d-a4ab-43c4-84e5-0933c84b4f4f": "swap", "82": "swap",
  "ebd0a0a2-b9e5-4433-87c0-68b6b72699c7": "data", "07": "data",
};

/** The choice that matches a partition's current type, or no choice ("") when it is not one of the three or not known. */
export function currentTypeChoice(typeId?: string): string {
  return TYPE_IDS[(typeId ?? "").trim().toLowerCase()] ?? "";
}

/** Whether a step of the result says the node's kernel has not taken the change: it is not "done" for that part. */
export function kernelNotice(step: string): boolean {
  return /^(the kernel (still has|has a different|does not list)|could not tell whether the kernel)/.test(step);
}

/**
 * Whether the disk may have its backup partition table away from the end, as after cloning onto a larger card: a GPT
 * with a good stretch of the disk after everything the table reaches. The node decides; this only chooses whether to
 * offer the button.
 */
export function backupMaybeMisplaced(disk: StorageDiskInfo): boolean {
  if (disk.table !== "gpt" || !disk.size_bytes) return false;
  const ends = [...(disk.partitions ?? []).map((p) => (p.start_bytes ?? 0) + (p.size_bytes ?? 0)), ...(disk.free ?? []).map((g) => (g.start_bytes ?? 0) + (g.size_bytes ?? 0))];
  return disk.size_bytes - Math.max(0, ...ends) > 2 * MIB;
}

const GROW_FS = ["ext2", "ext3", "ext4", "xfs"];

/** Whether the grow button is offered: the last partition, free space right after it, a mounted ext or xfs file system. The node decides again. */
export function growable(disk: StorageDiskInfo, p: StoragePartitionInfo): boolean {
  const end = (p.start_bytes ?? 0) + (p.size_bytes ?? 0);
  if ((disk.partitions ?? []).some((q) => (q.start_bytes ?? 0) > (p.start_bytes ?? 0))) return false;
  if (!GROW_FS.includes(p.fstype ?? "") || (p.mountpoints ?? []).length === 0) return false;
  return (disk.free ?? []).some((g) => (g.start_bytes ?? 0) === end && (g.size_bytes ?? 0) >= MIB);
}

/** Whether the remove button is offered: not while the partition is mounted or used by something. The node decides again. */
export function removable(p: StoragePartitionInfo): boolean {
  if ((p.mountpoints ?? []).length > 0 || (p.used_by ?? []).length > 0) return false;
  if (KEPT_FS.includes((p.fstype ?? "").toLowerCase())) return false;
  return !KEPT_TYPES.includes((p.type_id ?? "").toLowerCase());
}

/** File systems that mark swap, LVM, LUKS and RAID members: the node refuses these, so no button. */
const KEPT_FS = ["swap", "lvm2_member", "crypto_luks", "linux_raid_member"];
/** EFI system, BIOS boot (GPT GUIDs) and the DOS EFI byte. */
const KEPT_TYPES = ["c12a7328-f81f-11d2-ba4b-00a0c93ec93b", "21686148-6449-6e6f-744e-656564454649", "ef", "0xef"];

/** Whole MiB from what was typed; a blank is the rest of the gap (0), anything else that is not a whole number is NaN. */
export function mibToBytes(text: string): number {
  const t = text.trim();
  if (t === "") return 0;
  return /^[0-9]+$/.test(t) ? Number(t) * MIB : NaN;
}

/** The request that asks the node for a plan. The same fields go back with the tick, so the node checks the same ask. */
export function partitionAsk(disk: string, f: PartitionForm): PartitionRequest {
  const r: PartitionRequest = { action: f.action, disk };
  if (f.action === "add") {
    r.gap_start_bytes = f.gapStart ?? 0;
    r.size_bytes = mibToBytes(f.sizeMiB);
    if (f.label) r.label = f.label;
    r.type_id = f.typeId;
  } else {
    if (f.action === "movebackup") return r;
    r.number = f.number;
    if (f.action === "grow" || f.action === "delete") return r;
    if (f.action === "label") r.label = f.label;
    else r.type_id = f.typeId;
  }
  return r;
}

/** Whether a form can be sent for a plan at all. */
export function formComplete(f: PartitionForm): boolean {
  if (f.action === "add") return f.gapStart !== undefined && !Number.isNaN(mibToBytes(f.sizeMiB));
  if (f.action === "movebackup") return true;
  if (f.action === "grow" || f.action === "delete") return f.number !== undefined;
  if (f.action === "label") return f.number !== undefined && f.label.trim() !== "";
  return f.number !== undefined && f.typeId !== "";
}

/** The tick belongs to one plan: another digest starts unticked. */
export function tickFor(saved: { digest: string; ticked: boolean } | null, plan: PartitionPlan): boolean {
  return !!saved && saved.digest === plan.digest && saved.ticked;
}

/** Whether Apply may be pressed: the node refuses nothing and the person ticked this plan. */
export function partitionReady(plan: PartitionPlan, ticked: boolean): boolean {
  return plan.refusals.length === 0 && ticked && plan.digest !== "";
}

/** The request for the plan that was read: the ask, the serial and world-wide name shown, the digest, and the tick. */
export function partitionApplyRequest(ask: PartitionRequest, plan: PartitionPlan, ticked: boolean): PartitionRequest {
  return { ...ask, serial: plan.serial, wwn: plan.wwn ?? "", plan_digest: plan.digest, ack: ticked };
}

export function PartitionPlanView({ plan, busy, onApply }: { plan: PartitionPlan; busy?: boolean; onApply: (ticked: boolean) => void }) {
  const [saved, setSaved] = useState<{ digest: string; ticked: boolean } | null>(null);
  const ticked = tickFor(saved, plan);
  return (
    <div className="mt-3 space-y-2 rounded-lg border border-indigo-500/50 bg-slate-950/60 p-3 text-sm" role="group" aria-label="Review the partition change">
      <p className="font-medium text-slate-100">{plan.summary || "Partition change"}</p>
      {/* What can lose data comes first, before the detail */}
      {(plan.warnings ?? []).map((w) => <p key={w} className="text-amber-300">{w}</p>)}
      <p className="text-slate-300">{`${plan.before || ""} → ${plan.after || ""}`}</p>
      <p className="text-slate-300">
        <span className="text-slate-500">Disk:</span> {`${plan.disk}, ${plan.model || "unknown model"}, ${fmtBytes(plan.disk_size_bytes ?? 0)}, ${(plan.table ?? "").toUpperCase() || "no"} table`}
      </p>
      <p className="text-slate-300"><span className="text-slate-500">Serial number:</span> {plan.serial || "none reported"}{plan.wwn ? ` (wwn ${plan.wwn})` : ""}</p>
      {plan.identity_note && <p className="text-amber-300">{plan.identity_note}</p>}
      {(plan.ids ?? []).length > 0 && (
        <ul className="list-disc pl-5 font-mono text-xs text-slate-300">{plan.ids.map((i) => <li key={i}>{i}</li>)}</ul>
      )}
      {(plan.steps ?? []).length > 0 && <ol className="list-decimal pl-5 text-slate-300">{plan.steps.map((s) => <li key={s}>{s}</li>)}</ol>}
      {(plan.refusals ?? []).length > 0 ? (
        <div className="text-rose-300"><p>This is not changed from here:</p><ul className="list-disc pl-5">{plan.refusals.map((r) => <li key={r}>{r}</li>)}</ul></div>
      ) : (
        <>
          {plan.action === "grow" ? (
            <p className="font-medium text-amber-300">Growing a file system cannot be undone. The partition table is saved first and put back if the partition cannot be made larger, but not once the file system has been grown. Files are not touched.</p>
          ) : plan.action === "delete" ? (
            <p className="font-medium text-amber-300">The data in the partition is not erased, but it can no longer be reached through the table, and anything that names the partition stops matching. The table is saved first; putting it back restores the partition as long as nothing was written to that space.</p>
          ) : (
            <p className="text-slate-400">The partition table is saved first and put back if the change does not work. The data in the partitions is not touched.</p>
          )}
          <label className="block text-slate-200">
            <input type="checkbox" aria-label="Confirm this disk" checked={ticked} onChange={(e) => setSaved({ digest: plan.digest, ticked: e.target.checked })} />
            {` This is the disk I mean: ${plan.disk}, serial ${plan.serial || "none reported"}, ${fmtBytes(plan.disk_size_bytes ?? 0)}${plan.action === "grow" ? ". I understand that growing the file system cannot be undone" : ""}${plan.action === "delete" ? ". I understand this partition will no longer be reachable through the table" : ""}`}
          </label>
          <Button disabled={busy || !partitionReady(plan, ticked)} onClick={() => onApply(ticked)}>Apply</Button>
        </>
      )}
    </div>
  );
}

const field = "rounded-lg border border-slate-600 bg-slate-950/80 px-2 py-1";

function FormFields({ disk, form, onChange }: { disk: StorageDiskInfo; form: PartitionForm; onChange: (f: PartitionForm) => void }) {
  const set = (p: Partial<PartitionForm>) => onChange({ ...form, ...p });
  const gpt = disk.table === "gpt";
  const typePick = (
    <select aria-label="Partition type" value={form.typeId} onChange={(e) => set({ typeId: e.target.value })} className={field}>
      {form.typeId === "" && <option value="">Choose a type</option>}
      {TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
    </select>
  );
  const name = (
    <input aria-label="Partition name" placeholder="name" maxLength={36} value={form.label} onChange={(e) => set({ label: e.target.value })} className={`${field} w-40`} />
  );
  if (form.action === "add") {
    return (
      <>
        <input aria-label="Size in MiB" placeholder="size in MiB (blank: the rest)" inputMode="numeric" value={form.sizeMiB} onChange={(e) => set({ sizeMiB: e.target.value })} className={`${field} w-56`} />
        {gpt && name}
        {typePick}
      </>
    );
  }
  if (form.action === "grow" || form.action === "movebackup" || form.action === "delete") return null;
  return form.action === "label" ? name : typePick;
}

function formTitle(f: PartitionForm, disk: StorageDiskInfo): string {
  if (f.action === "add") return `Add a partition in the free space at ${fmtBytes(f.gapStart ?? 0)}`;
  const p = (disk.partitions ?? []).find((q) => q.number === f.number);
  if (f.action === "delete") return `Remove ${p?.path ?? "the partition"} from the partition table`;
  if (f.action === "movebackup") return `Move the backup copy of the partition table of ${disk.path ?? "this disk"} to the end of the disk`;
  if (f.action === "grow") return `Grow ${p?.path ?? "the partition"} and its file system into the free space after it`;
  return `${f.action === "label" ? "Rename" : "Set the type of"} ${p?.path ?? "partition"}`;
}

/** Whether partitions of this disk may be offered for change at all; the node decides what it allows. */
export function changeable(disk: StorageDiskInfo): boolean {
  return !disk.root_disk && (disk.table === "gpt" || disk.table === "dos");
}

/** Add a partition in a free gap, rename one (GPT) or set its type. Each change shows the node's plan first. */
export function PartitionChanges({ nodeId, disk }: { nodeId: number; disk: StorageDiskInfo }) {
  const [form, setForm] = useState<PartitionForm | null>(null);
  const plan = usePlanPartition(nodeId);
  const apply = useApplyPartition(nodeId);
  if (!changeable(disk) || !disk.path) return null;
  const start = (f: PartitionForm) => { plan.reset(); apply.reset(); setForm(f); };
  const edit = (f: PartitionForm) => { plan.reset(); setForm(f); };
  const parts = disk.partitions ?? [];
  const gaps = disk.free ?? [];
  const btn = "rounded border border-slate-600 px-2 py-0.5 text-xs text-slate-200 hover:bg-slate-800";
  return (
    <div className="mt-3 border-t border-slate-800 pt-2">
      <p className="text-xs text-slate-400">Changes to the partition table. Nothing here touches the data in a partition.</p>
      <div className="mt-1 flex flex-wrap gap-1">
        {parts.map((p: StoragePartitionInfo) => (
          <span key={p.path} className="inline-flex gap-1">
            {disk.table === "gpt" && <button type="button" className={btn} onClick={() => start({ action: "label", number: p.number, sizeMiB: "", label: p.label ?? "", typeId: "linux" })}>{`Rename ${p.number}`}</button>}
            <button type="button" className={btn} onClick={() => start({ action: "type", number: p.number, sizeMiB: "", label: "", typeId: currentTypeChoice(p.type_id) })}>{`Set type of ${p.number}`}</button>
            {removable(p) && <button type="button" className={btn} onClick={() => start({ action: "delete", number: p.number, sizeMiB: "", label: "", typeId: "" })}>{`Remove ${p.number}`}</button>}
            {growable(disk, p) && <button type="button" className={btn} onClick={() => start({ action: "grow", number: p.number, sizeMiB: "", label: "", typeId: "" })}>{`Grow ${p.number}`}</button>}
          </span>
        ))}
        {backupMaybeMisplaced(disk) && <button type="button" className={btn} onClick={() => start({ action: "movebackup", sizeMiB: "", label: "", typeId: "" })}>Move backup table to the end</button>}
        {gaps.map((g) => (
          <button key={g.start_bytes ?? 0} type="button" className={btn} onClick={() => start({ action: "add", gapStart: g.start_bytes ?? 0, sizeMiB: "", label: "", typeId: "linux" })}>{`Add in ${fmtBytes(g.size_bytes ?? 0)} free`}</button>
        ))}
      </div>
      {form && (
        <div className="mt-2 space-y-2">
          <p className="text-sm font-medium text-slate-100">{formTitle(form, disk)}</p>
          {!apply.isSuccess && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <FormFields disk={disk} form={form} onChange={edit} />
              <Button disabled={!formComplete(form) || plan.isPending || apply.isPending} onClick={() => { apply.reset(); plan.mutate(partitionAsk(disk.path!, form)); }}>Review</Button>
            </div>
          )}
          {plan.error && <PlanError error={plan.error} />}
          {plan.data && !apply.isSuccess && (
            <PartitionPlanView key={plan.data.digest} plan={plan.data} busy={apply.isPending} onApply={(t) => apply.mutate(partitionApplyRequest(partitionAsk(disk.path!, form), plan.data!, t), { onError: () => plan.reset() })} />
          )}
          {apply.error && <ErrorState error={apply.error} />}
          {apply.data && (
            <div className="text-sm" role="status">
              <p className="text-emerald-300">{apply.data.summary} is done{apply.data.action === "grow" ? "" : " in the partition table"}.</p>
              <ul className="list-disc pl-5 text-slate-300">{apply.data.steps.filter((s) => !kernelNotice(s)).map((s) => <li key={s}>{s}</li>)}</ul>
              {apply.data.steps.filter(kernelNotice).map((s) => <p key={s} className="mt-1 text-amber-300">{`The node's kernel has not picked this up yet: ${s}`}</p>)}
              {apply.data.saved_table && <p className="text-slate-400">{`The table as it was is kept in ${apply.data.saved_table} on the node.`}</p>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
