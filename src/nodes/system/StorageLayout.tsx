import { useState } from "react";
import { useStorageLayout, type RaidArrayInfo, type StorageDiskInfo, type StorageLayout } from "@/api/hooks";
import { Button, Card, Empty, ErrorState, fmtBytes } from "@/components/ui";
import { isAgentTooOld } from "./NodeSystem";
import { LvmChanges } from "./LvmChange";
import { PartitionChanges } from "./PartitionChange";
import { RaidChanges } from "./RaidChange";

/** Size in words, or a dash for none. Missing numbers in the node's answer are zero. */
export const sizeText = (n?: number) => (n ? fmtBytes(n) : "–");

/** How far a rebuild or check has got, or nothing when the array is idle. */
export function raidProgressText(a: RaidArrayInfo): string {
  if (!a.sync_action || a.sync_action === "idle") return "";
  return `${a.sync_action} ${(a.sync_percent && a.sync_percent > 0 ? a.sync_percent : 0).toFixed(1)}%`;
}

function DiskCard({ d, nodeId }: { d: StorageDiskInfo; nodeId?: number }) {
  const parts = d.partitions ?? [];
  return (
    <Card title={d.path ?? "disk"}>
      <p className="text-sm text-slate-300">
        {sizeText(d.size_bytes)}
        {d.table ? ` · ${d.table.toUpperCase()} partition table` : d.table_known ? " · no partition table" : ""}
        {d.root_disk ? " · holds the root file system" : ""}
      </p>
      {d.note && <p className="mt-1 text-sm text-amber-300">{d.note}</p>}
      {parts.length > 0 && (
        <table className="mt-2 w-full text-left text-sm">
          <thead className="text-xs text-slate-400"><tr><th>#</th><th>Size</th><th>File system</th><th>Name</th><th>Mounted at</th><th>Used by</th></tr></thead>
          <tbody>
            {parts.map((p) => (
              <tr key={p.path} className="border-t border-slate-800 align-top">
                <td className="py-1 font-mono text-slate-300">{p.number ?? ""}</td>
                <td className="py-1">{sizeText(p.size_bytes)}</td>
                <td className="py-1">{p.fstype || "none seen"}{p.fs_label ? ` (${p.fs_label})` : ""}</td>
                <td className="py-1 text-slate-300">{p.label ?? ""}</td>
                <td className="py-1 font-mono text-xs">{(p.mountpoints ?? []).join(", ")}</td>
                <td className="py-1 text-xs text-indigo-300">{(p.used_by ?? []).join(", ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {(d.free?.length ?? 0) > 0 && <p className="mt-2 text-xs text-slate-400">{`Free space: ${d.free!.map((g) => fmtBytes(g.size_bytes ?? 0)).join(", ")}`}</p>}
      {nodeId !== undefined && <PartitionChanges nodeId={nodeId} disk={d} />}
    </Card>
  );
}

function LvmCard({ data, nodeId }: { data: StorageLayout; nodeId?: number }) {
  if (!data.lvm_installed) return <Card title="LVM"><Empty>The LVM tools are not installed on this node.</Empty></Card>;
  if (!data.lvm_known) {
    // The node says why LVM was not read when it could not; only without such a note was LVM not looked for.
    const noted = (data.warnings ?? []).some((w) => /lvm/i.test(w));
    return (
      <Card title="LVM">
        <Empty>{noted ? "LVM was not read: see the note above." : "No LVM volumes were seen on this node, so the LVM tools were not run."}</Empty>
        {nodeId !== undefined && !noted && <LvmChanges nodeId={nodeId} data={data} />}
      </Card>
    );
  }
  return (
    <Card title="LVM">
      <ul className="space-y-1 text-sm">
        {(data.vgs ?? []).map((v) => <li key={v.name}>{`Group ${v.name}: ${sizeText(v.size_bytes)}, ${sizeText(v.free_bytes)} free, ${v.pv_count ?? 0} physical, ${v.lv_count ?? 0} logical`}</li>)}
        {(data.pvs ?? []).map((p) => <li key={p.name} className="text-slate-300">{`Physical ${p.name} in ${p.vg || "no group"}: ${sizeText(p.size_bytes)}`}</li>)}
        {(data.lvs ?? []).map((l) => (
          <li key={`${l.vg}/${l.name}`} className="text-slate-300">
            {`Volume ${l.vg}/${l.name}: ${sizeText(l.size_bytes)}${l.kind ? ` ${l.kind}` : ""}${l.active ? "" : ", not active"}${l.open ? ", in use" : ""}${l.mountpoints?.length ? `, mounted at ${l.mountpoints.join(", ")}` : ""}`}
          </li>
        ))}
      </ul>
      {nodeId !== undefined && <LvmChanges nodeId={nodeId} data={data} />}
    </Card>
  );
}

function RaidCard({ data, nodeId }: { data: StorageLayout; nodeId?: number }) {
  const raids = data.raids ?? [];
  const changes = nodeId !== undefined ? <RaidChanges nodeId={nodeId} data={data} /> : null;
  if (!data.raid_known && raids.length === 0) return <Card title="Software RAID"><Empty>This node does not show software RAID.</Empty>{changes}</Card>;
  if (raids.length === 0) return <Card title="Software RAID"><Empty>No software RAID arrays.</Empty>{changes}</Card>;
  return (
    <Card title="Software RAID">
      <ul className="space-y-2 text-sm">
        {raids.map((a) => (
          <li key={a.name}>
            <p><span className="font-mono">{a.name}</span>{` ${a.level ?? ""} · ${sizeText(a.size_bytes)} · ${a.state ?? "state unknown"}`}{a.degraded ? <span className="ml-2 text-red-300">degraded</span> : null}{raidProgressText(a) ? ` · ${raidProgressText(a)}` : ""}</p>
            <p className="text-xs text-slate-400">{(a.members ?? []).map((m) => `${m.device} (${m.state || "unknown"})`).join(", ")}{a.mountpoints?.length ? ` · mounted at ${a.mountpoints.join(", ")}` : ""}</p>
          </li>
        ))}
      </ul>
      {changes}
    </Card>
  );
}

/** With a node id (admins only) each disk also offers partition changes. */
export function StorageLayoutView({ data, nodeId }: { data: StorageLayout; nodeId?: number }) {
  const disks = data.disks ?? [];
  return (
    <div className="space-y-4">
      {(data.warnings ?? []).map((w) => <p key={w} className="text-sm text-amber-300">{w}</p>)}
      {disks.length === 0 ? <Card title="Partitions"><Empty>No disks were found.</Empty></Card> : disks.map((d) => <DiskCard key={d.path} d={d} nodeId={nodeId} />)}
      <LvmCard data={data} nodeId={nodeId} />
      <RaidCard data={data} nodeId={nodeId} />
      {data.truncated && <p className="text-xs text-slate-500">One of the lists was cut short.</p>}
    </div>
  );
}

/** Partitions, LVM and RAID. Read on request only: reading a partition table wakes a disk that has spun down. */
export function StorageLayoutCard({ nodeId }: { nodeId: number }) {
  const [asked, setAsked] = useState(false);
  const q = useStorageLayout(nodeId, asked);
  if (isAgentTooOld(q.error)) return null;
  return (
    <div className="space-y-4">
      <Card title="Partitions, LVM and RAID">
        <p className="text-sm text-slate-400">Reading the layout wakes any disk that has spun down, so it is read only when you ask and is not refreshed on its own.</p>
        <div className="mt-2">
          <Button disabled={q.isFetching} onClick={() => (asked ? void q.refetch() : setAsked(true))}>{asked ? "Read again" : "Read the layout"}</Button>
        </div>
        {q.isFetching && <p className="mt-2 text-sm text-slate-400">Reading the layout…</p>}
        {q.error && <ErrorState error={q.error} />}
      </Card>
      {q.data && <StorageLayoutView data={q.data} nodeId={nodeId} />}
    </div>
  );
}
