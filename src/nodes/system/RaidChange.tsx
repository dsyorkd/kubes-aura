import { useState } from "react";
import { useApplyRaid, usePlanRaid, type RaidArrayInfo, type RaidRequest, type StorageLayout } from "@/api/hooks";
import { Button, ErrorState, fmtBytes } from "@/components/ui";
import { freePartitions } from "./LvmChange";
import { PlanError } from "./NodeSystem";
import { StoragePlanView } from "./StoragePlan";

const field = "rounded-lg border border-slate-600 bg-slate-950/80 px-2 py-1";
const LEVELS = ["raid1", "raid5", "raid6", "raid10"] as const;
const MIN: Record<string, number> = { raid1: 2, raid5: 3, raid6: 4, raid10: 4 };

/** What the person is asking for, before the node has made a plan. */
export interface RaidForm { action: RaidRequest["action"]; array: string; level: string; devices: string[]; device: string; newDevice: string }

export const emptyRaidForm = (action: RaidForm["action"], array = ""): RaidForm => ({ action, array, level: "raid1", devices: [], device: "", newDevice: "" });

/** Whether a plan can be asked for: the name, the level's minimum of partitions, or the one device. The node checks the rest. */
export function raidFormComplete(f: RaidForm): boolean {
  if (f.array.trim() === "") return false;
  if (f.action === "create") return f.devices.length >= (MIN[f.level] ?? 2);
  if (f.action === "addspare" || f.action === "remove") return f.device !== "";
  if (f.action === "replace") return f.device !== "" && f.newDevice !== "";
  return true;
}

/** The request that asks the node for a plan. The same fields go back with the tick. */
export function raidAsk(f: RaidForm): RaidRequest {
  if (f.action === "create") return { action: "create", array: f.array.trim(), level: f.level, devices: [...f.devices] };
  if (f.action === "stop" || f.action === "saveconf") return { action: f.action, array: f.array };
  if (f.action === "replace") return { action: "replace", array: f.array, device: f.device, new_device: f.newDevice };
  return { action: f.action, array: f.array, device: f.device };
}

/** The array the node runs from: nothing is offered for it, whatever the node would say. */
export function isRootArray(a: RaidArrayInfo): boolean {
  return (a.mountpoints ?? []).includes("/");
}

/** Whether an array can be stopped from here: nothing is mounted on it. The node checks the rest. */
export function stoppable(a: RaidArrayInfo): boolean {
  return (a.mountpoints ?? []).length === 0;
}

/** The words beside the tick for each change. */
export function raidTick(action: RaidForm["action"]): string {
  if (action === "create") return "I have compared the devices and their ids with the disks I mean, and I understand that anything on these partitions is overwritten";
  if (action === "remove") return "I understand the array runs without this member until another one is added";
  if (action === "addspare") return "I understand anything on this partition is overwritten";
  if (action === "replace") return "I understand anything on the new partition is overwritten, and that the old member is only marked failed when the copy ends: it stays listed until I use Take out, which removes it from the array";
  if (action === "saveconf") return "I understand the boot image is not rebuilt from here, so the name may not hold after a restart until it is";
  return "I understand the array stops and is not started again from here";
}

function title(f: RaidForm): string {
  if (f.action === "create") return "Make a RAID array";
  if (f.action === "addspare") return `Add a spare to ${f.array}`;
  if (f.action === "remove") return `Take a member out of ${f.array}`;
  if (f.action === "replace") return `Replace ${f.device} in ${f.array}`;
  if (f.action === "saveconf") return `Save ${f.array} in mdadm.conf`;
  return `Stop ${f.array}`;
}

function RaidFields({ data, form, onChange }: { data: StorageLayout; form: RaidForm; onChange: (f: RaidForm) => void }) {
  const set = (p: Partial<RaidForm>) => onChange({ ...form, ...p });
  const free = freePartitions(data);
  if (form.action === "create") {
    return (
      <div className="w-full space-y-1">
        <input aria-label="Array name" placeholder="array name" maxLength={32} value={form.array} onChange={(e) => set({ array: e.target.value })} className={`${field} w-44`} />
        <select aria-label="RAID level" value={form.level} onChange={(e) => set({ level: e.target.value })} className={`${field} ml-2`}>
          {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
        </select>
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
  if (form.action === "addspare" || form.action === "replace") {
    const replacing = form.action === "replace";
    return (
      <select aria-label={replacing ? "New partition" : "Spare partition"} value={replacing ? form.newDevice : form.device}
        onChange={(e) => set(replacing ? { newDevice: e.target.value } : { device: e.target.value })} className={field}>
        <option value="">Choose a partition</option>
        {free.map((p) => <option key={p.path} value={p.path}>{`${p.path} (${fmtBytes(p.size)})`}</option>)}
      </select>
    );
  }
  return null;
}

/** Make an array, and add a spare to, take a member out of, or stop one. Each change shows the node's plan first. */
export function RaidChanges({ nodeId, data }: { nodeId: number; data: StorageLayout }) {
  const [form, setForm] = useState<RaidForm | null>(null);
  const plan = usePlanRaid(nodeId);
  const apply = useApplyRaid(nodeId);
  if (!data.mdadm_installed) return null;
  const start = (f: RaidForm) => { plan.reset(); apply.reset(); setForm(f); };
  const edit = (f: RaidForm) => { plan.reset(); setForm(f); };
  const btn = "rounded border border-slate-600 px-2 py-0.5 text-xs text-slate-200 hover:bg-slate-800";
  const ready = form !== null && raidFormComplete(form);
  return (
    <div className="mt-3 border-t border-slate-800 pt-2">
      <p className="text-xs text-slate-400">Changes to software RAID. Nothing is reshaped or forced from here.</p>
      <div className="mt-1 flex flex-wrap gap-1">
        <button type="button" className={btn} onClick={() => start(emptyRaidForm("create"))}>Make an array</button>
        {(data.raids ?? []).filter((a) => !isRootArray(a)).map((a) => (
          <span key={a.name} className="inline-flex flex-wrap gap-1">
            <button type="button" className={btn} onClick={() => start(emptyRaidForm("addspare", a.name))}>{`Add a spare to ${a.name}`}</button>
            {(a.members ?? []).map((m) => (
              <span key={m.device} className="inline-flex gap-1">
                <button type="button" className={btn} onClick={() => start({ ...emptyRaidForm("replace", a.name), device: m.device ?? "" })}>{`Replace ${m.device} in ${a.name}`}</button>
                <button type="button" className={btn} onClick={() => start({ ...emptyRaidForm("remove", a.name), device: m.device ?? "" })}>{`Take ${m.device} out of ${a.name}`}</button>
              </span>
            ))}
            <button type="button" className={btn} onClick={() => start(emptyRaidForm("saveconf", a.name))}>{`Save ${a.name} in mdadm.conf`}</button>
            {stoppable(a) && <button type="button" className={btn} onClick={() => start(emptyRaidForm("stop", a.name))}>{`Stop ${a.name}`}</button>}
          </span>
        ))}
      </div>
      {form && (
        <div className="mt-2 space-y-2">
          <p className="text-sm font-medium text-slate-100">{title(form)}</p>
          {!apply.isSuccess && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <RaidFields data={data} form={form} onChange={edit} />
              <Button disabled={!ready || plan.isPending || apply.isPending} onClick={() => { apply.reset(); plan.mutate(raidAsk(form)); }}>Review</Button>
            </div>
          )}
          {plan.error && <PlanError error={plan.error} />}
          {plan.data && !apply.isSuccess && (
            <StoragePlanView key={plan.data.digest} plan={plan.data} tickText={raidTick(form.action)} busy={apply.isPending}
              onApply={(t) => apply.mutate({ ...raidAsk(form), plan_digest: plan.data!.digest, ack: t }, { onError: () => plan.reset() })} />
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
