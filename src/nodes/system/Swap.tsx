import { useState } from "react";
import { useApplySystemChange, usePlanSystemChange, useSwap, type SwapResponse, type SystemChangeRequest } from "@/api/hooks";
import { Button, Card, Empty, ErrorState, fmtBytes } from "@/components/ui";
import { ChangeOutcome, ChangePlan, PlanError, isAgentTooOld } from "./NodeSystem";

/** What to send to make the swap file. The size is whole megabytes, at least 64. */
export function swapCreateRequest(mb: string): SystemChangeRequest | null {
  if (!/^\d+$/.test(mb.trim())) return null;
  const n = Number(mb.trim());
  if (!Number.isSafeInteger(n) || n < 64 || n > 1_000_000) return null;
  return { kind: "swap", swap_action: "create_file", swap_mb: n };
}

/** What to send to take the swap file made here away. */
export function swapRemoveRequest(): SystemChangeRequest {
  return { kind: "swap", swap_action: "remove_file" };
}

/** A size the node reports in kilobytes, in words. A missing size is not zero. */
export function kbText(kb?: number): string {
  if (kb === undefined) return "unknown";
  return kb === 0 ? "0 B" : fmtBytes(kb * 1024);
}

/** How a swap area is described in the list. */
export function swapKind(d: { kind?: string; zram?: boolean }): string {
  return d.zram ? "compressed memory" : d.kind === "partition" ? "partition" : "file";
}

export function SwapView({ nodeId, data }: { nodeId: number; data: SwapResponse }) {
  const plan = usePlanSystemChange(nodeId);
  const apply = useApplySystemChange(nodeId);
  const [req, setReq] = useState<SystemChangeRequest | null>(null);
  const [mb, setMb] = useState("1024");
  const start = (r: SystemChangeRequest | null) => { if (!r) return; setReq(r); apply.reset(); plan.mutate(r); };
  const field = "rounded border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-slate-100";
  const devices = data.devices ?? [];
  const ours = devices.some((d) => d.ours) || (data.saved ?? []).some((s) => s.ours);
  const busy = plan.isPending || apply.isPending;
  const create = swapCreateRequest(mb);
  return (
    <div className="space-y-4">
      <Card title="Swap">
        {(data.warnings ?? []).map((w) => <p key={w} className="text-sm text-amber-300">{w}</p>)}
        <p className="text-sm text-slate-400">Memory {kbText(data.memory_kb)}, free to use {kbText(data.available_kb)}.</p>
        {devices.length === 0 ? <Empty>This node has no swap in use.</Empty> : (
          <ul className="mt-1">
            {devices.map((d) => (
              <li key={d.name} className="flex flex-wrap items-center gap-2 border-b border-slate-800 py-2 text-sm last:border-0">
                <span className="font-mono text-slate-100">{d.name}</span>
                <span className="text-slate-400">{swapKind(d)} · {kbText(d.size_kb)}, {kbText(d.used_kb ?? 0)} used{d.priority !== undefined ? ` · priority ${d.priority}` : ""}</span>
                {d.ours && <span className="text-xs text-indigo-300">made here</span>}
              </li>
            ))}
          </ul>
        )}
        {(data.saved?.length ?? 0) > 0 && (
          <p className="mt-2 text-xs text-slate-500">Set up at start by the node's fstab: {data.saved!.map((s) => s.spec).join(", ")}</p>
        )}
        {data.zram_config && <p className="mt-2 text-xs text-slate-500">Compressed memory is set up by {data.zram_config}. It is not changed from here.</p>}
        {plan.error && <PlanError error={plan.error} />}
        {plan.data && <ChangePlan plan={plan.data} busy={apply.isPending} onApply={() => { if (req) apply.mutate(req); }} />}
        <ChangeOutcome result={apply.data} error={apply.error} />
      </Card>
      {data.can_change === false ? (
        <Card title="Swap file"><Empty>This node's swap cannot be changed from here{data.netboot ? ": it starts from the network, and swap on a network disk would be slow and fragile" : ""}.</Empty></Card>
      ) : (
        <Card title="Swap file">
          {ours ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-slate-300">A swap file made here is set up.</span>
              <Button variant="outline" disabled={busy} onClick={() => start(swapRemoveRequest())}>Take it away</Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <input aria-label="Size in megabytes" inputMode="numeric" value={mb} onChange={(e) => setMb(e.target.value)} className={`w-28 ${field}`} />
              <span className="text-sm text-slate-400">MB</span>
              <Button disabled={busy || !create} onClick={() => start(create)}>Review</Button>
            </div>
          )}
          <p className="mt-2 text-xs text-slate-500">One file, kept at a fixed place and listed in fstab with a Pi Controller mark. {data.free_bytes !== undefined ? `${fmtBytes(data.free_bytes)} free on ${data.fs_type || "the system disk"}. ` : ""}The node refuses sizes over half the free space.</p>
        </Card>
      )}
    </div>
  );
}

export function SwapCard({ nodeId }: { nodeId: number }) {
  const q = useSwap(nodeId);
  if (q.isLoading) return <Card title="Swap"><Empty>Reading the swap settings…</Empty></Card>;
  if (isAgentTooOld(q.error)) return null; // the other cards on this page already say the agent is old
  if (q.error || !q.data) return <Card title="Swap"><ErrorState error={q.error ?? new Error("No answer")} /></Card>;
  return <SwapView nodeId={nodeId} data={q.data} />;
}
