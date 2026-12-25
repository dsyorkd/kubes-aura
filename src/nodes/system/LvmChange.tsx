import { useState } from "react";
import { useApplyLvm, usePlanLvm, type LvmRequest, type StorageLayout } from "@/api/hooks";
import { Button, ErrorState, fmtBytes } from "@/components/ui";
import { PlanError } from "./NodeSystem";
import { removable } from "./PartitionChange";
import { StoragePlanView } from "./StoragePlan";

const MIB = 1024 * 1024;
const field = "rounded-lg border border-slate-600 bg-slate-950/80 px-2 py-1";

/** What the person is asking for, before the node has made a plan. */
export interface LvmForm {
  action: "createvg" | "createlv" | "extendlv"; vg: string; lv: string; devices: string[]; sizeMiB: string; allFree: boolean; fstype: string; growFs: boolean;
}

export const emptyLvmForm = (action: LvmForm["action"]): LvmForm => ({ action, vg: "", lv: "", devices: [], sizeMiB: "", allFree: false, fstype: "", growFs: false });

/** Whole MiB from what was typed, or NaN. */
export function lvmMiB(text: string): number {
  const t = text.trim();
  return /^[0-9]+$/.test(t) ? Number(t) * MIB : NaN;
}

/** Whether a plan can be asked for: the names, the devices and the size are there. The node checks the rest. */
export function lvmFormComplete(f: LvmForm): boolean {
  const named = f.vg.trim() !== "";
  if (f.action === "createvg") return named && f.devices.length > 0;
  const size = f.allFree || lvmMiB(f.sizeMiB) > 0;
  return named && f.lv.trim() !== "" && size;
}

/** The request that asks the node for a plan. The same fields go back with the tick. */
export function lvmAsk(f: LvmForm): LvmRequest {
  if (f.action === "createvg") return { action: "createvg", vg: f.vg.trim(), devices: [...f.devices] };
  const size = f.allFree ? { use_all_free: true } : { size_bytes: lvmMiB(f.sizeMiB) };
  if (f.action === "createlv") return { action: "createlv", vg: f.vg.trim(), lv: f.lv.trim(), ...size, ...(f.fstype ? { fstype: f.fstype } : {}) };
  return { action: "extendlv", vg: f.vg.trim(), lv: f.lv.trim(), ...size, ...(f.growFs ? { grow_fs: true } : {}) };
}

/** Partitions that show nothing on them and are not in use or a system partition: the ones a new group may take. */
export function freePartitions(data: StorageLayout): { path: string; size: number; disk: string }[] {
  const out: { path: string; size: number; disk: string }[] = [];
  for (const d of data.disks ?? []) {
    if (d.root_disk) continue;
    for (const p of d.partitions ?? []) if (p.path && removable(p) && !p.fstype) out.push({ path: p.path, size: p.size_bytes ?? 0, disk: d.path ?? "" });
  }
  return out;
}

const TITLES = { createvg: "Make a volume group", createlv: "Make a logical volume", extendlv: "Make a logical volume larger" } as const;

function tickText(action: LvmForm["action"]): string {
  if (action === "createvg") return "I have compared the devices and their ids with the disks I mean, and I understand that anything on these partitions is overwritten";
  if (action === "extendlv") return "I understand that making a volume larger cannot be undone from here";
  return "I understand what this makes";
}

function LvmFields({ data, form, onChange }: { data: StorageLayout; form: LvmForm; onChange: (f: LvmForm) => void }) {
  const set = (p: Partial<LvmForm>) => onChange({ ...form, ...p });
  const groups = data.vgs ?? [];
  const nameBox = (label: string, value: string, key: "vg" | "lv") => (
    <input aria-label={label} placeholder={label.toLowerCase()} maxLength={63} value={value} onChange={(e) => set({ [key]: e.target.value })} className={`${field} w-44`} />
  );
  const sizeBox = (
    <>
      <input aria-label="Size in MiB" placeholder={form.action === "extendlv" ? "add MiB" : "size in MiB"} inputMode="numeric" disabled={form.allFree} value={form.sizeMiB} onChange={(e) => set({ sizeMiB: e.target.value })} className={`${field} w-36`} />
      <label className="text-slate-300"><input type="checkbox" aria-label="All the free space" checked={form.allFree} onChange={(e) => set({ allFree: e.target.checked })} /> all the free space</label>
    </>
  );
  if (form.action === "createvg") {
    const free = freePartitions(data);
    return (
      <div className="w-full space-y-1">
        {nameBox("Group name", form.vg, "vg")}
        {free.length === 0 && <p className="text-slate-400">No partition on this node is free: a partition needs no file system, no use and no system role.</p>}
        {free.map((p) => (
          <label key={p.path} className="block text-slate-200">
            <input type="checkbox" aria-label={`Use ${p.path}`} checked={form.devices.includes(p.path)}
              onChange={(e) => set({ devices: e.target.checked ? [...form.devices, p.path] : form.devices.filter((d) => d !== p.path) })} />
            {` ${p.path} (${fmtBytes(p.size)}, on ${p.disk})`}
          </label>
        ))}
      </div>
    );
  }
  const vgPick = (
    <select aria-label="Volume group" value={form.vg} onChange={(e) => set({ vg: e.target.value, lv: form.action === "extendlv" ? "" : form.lv })} className={field}>
      <option value="">Choose a group</option>
      {groups.map((g) => <option key={g.name} value={g.name}>{`${g.name} (${fmtBytes(g.free_bytes ?? 0)} free)`}</option>)}
    </select>
  );
  if (form.action === "createlv") {
    return (
      <>
        {vgPick}{nameBox("Volume name", form.lv, "lv")}{sizeBox}
        <select aria-label="File system" value={form.fstype} onChange={(e) => set({ fstype: e.target.value })} className={field}>
          <option value="">No file system</option><option value="ext4">ext4</option><option value="xfs">xfs</option>
        </select>
      </>
    );
  }
  const volumes = (data.lvs ?? []).filter((l) => l.vg === form.vg && (l.kind === "linear" || !l.kind));
  return (
    <>
      {vgPick}
      <select aria-label="Volume" value={form.lv} onChange={(e) => set({ lv: e.target.value })} className={field}>
        <option value="">Choose a volume</option>
        {volumes.map((l) => <option key={l.name} value={l.name}>{`${l.name} (${fmtBytes(l.size_bytes ?? 0)})`}</option>)}
      </select>
      {sizeBox}
      <label className="text-slate-300"><input type="checkbox" aria-label="Grow the file system" checked={form.growFs} onChange={(e) => set({ growFs: e.target.checked })} /> grow the file system too</label>
    </>
  );
}

/** Make a volume group from free partitions, a logical volume in a group, or a volume larger. Each shows the node's plan first. */
export function LvmChanges({ nodeId, data }: { nodeId: number; data: StorageLayout }) {
  const [form, setForm] = useState<LvmForm | null>(null);
  const plan = usePlanLvm(nodeId);
  const apply = useApplyLvm(nodeId);
  if (!data.lvm_installed) return null;
  const start = (a: LvmForm["action"]) => { plan.reset(); apply.reset(); setForm(emptyLvmForm(a)); };
  const edit = (f: LvmForm) => { plan.reset(); setForm(f); };
  const btn = "rounded border border-slate-600 px-2 py-0.5 text-xs text-slate-200 hover:bg-slate-800";
  const hasGroups = (data.vgs ?? []).length > 0;
  return (
    <div className="mt-3 border-t border-slate-800 pt-2">
      <p className="text-xs text-slate-400">Changes to LVM. Nothing is removed or made smaller from here.</p>
      <div className="mt-1 flex flex-wrap gap-1">
        <button type="button" className={btn} onClick={() => start("createvg")}>Make a group</button>
        {hasGroups && <button type="button" className={btn} onClick={() => start("createlv")}>Make a volume</button>}
        {hasGroups && <button type="button" className={btn} onClick={() => start("extendlv")}>Make a volume larger</button>}
      </div>
      {form && (
        <div className="mt-2 space-y-2">
          <p className="text-sm font-medium text-slate-100">{TITLES[form.action]}</p>
          {!apply.isSuccess && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <LvmFields data={data} form={form} onChange={edit} />
              <Button disabled={!lvmFormComplete(form) || plan.isPending || apply.isPending} onClick={() => { apply.reset(); plan.mutate(lvmAsk(form)); }}>Review</Button>
            </div>
          )}
          {plan.error && <PlanError error={plan.error} />}
          {plan.data && !apply.isSuccess && (
            <StoragePlanView key={plan.data.digest} plan={plan.data} tickText={tickText(form.action)} busy={apply.isPending}
              onApply={(t) => apply.mutate({ ...lvmAsk(form), plan_digest: plan.data!.digest, ack: t }, { onError: () => plan.reset() })} />
          )}
          {apply.error && <ErrorState error={apply.error} />}
          {apply.data && (
            <div className="text-sm" role="status">
              <p className="text-emerald-300">{`${apply.data.summary} is done.`}</p>
              <ul className="list-disc pl-5 text-slate-300">{apply.data.steps.map((s) => <li key={s}>{s}</li>)}</ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
