import { useState } from "react";
import { useApplySystemChange, usePlanSystemChange, type SystemChangeRequest } from "@/api/hooks";
import { Button, Card } from "@/components/ui";
import { ChangeOutcome, ChangePlan, PlanError } from "./NodeSystem";
import type { WatchdogInfo } from "./types";

/** The shortest timeout the node accepts; shorter, a busy or slow-starting node can be restarted for nothing. */
export const WATCHDOG_MIN = 10;
const WATCHDOG_MAX = 3600;

/** The request to turn the watchdog on with a timeout, or null while the box holds no usable whole number of seconds. */
export function watchdogSetRequest(seconds: string, ackRisk = false, max = WATCHDOG_MAX): SystemChangeRequest | null {
  const t = seconds.trim();
  if (!/^[0-9]{1,5}$/.test(t)) return null;
  const n = Number(t);
  if (n < WATCHDOG_MIN || n > Math.min(max || WATCHDOG_MAX, WATCHDOG_MAX)) return null;
  return { kind: "watchdog", watchdog_action: "set", watchdog_seconds: n, ack_risk: ackRisk || undefined };
}

export const watchdogRemoveRequest = (): SystemChangeRequest => ({ kind: "watchdog", watchdog_action: "remove" });

/** What the node's watchdog is doing, in words. */
export function watchdogText(w: WatchdogInfo): string {
  if (!w.present) return "This node has no hardware watchdog.";
  const name = w.identity ? ` (${w.identity})` : "";
  if (w.ours) return `On${name}: the node restarts itself after ${w.set_seconds} seconds without an answer from the system.`;
  if (w.active) return `Running${name}, set by something else, with a timeout of ${w.timeout_seconds ?? "?"} seconds.`;
  return `Present${name} but not running: a node that hangs stays hung until someone restarts it.`;
}

/** The hardware watchdog: it restarts a node that hangs. A wrong setting can restart a node again and again, so the change asks for a tick. */
export function WatchdogCard({ nodeId, info, netboot }: { nodeId: number; info?: WatchdogInfo; netboot?: boolean }) {
  const plan = usePlanSystemChange(nodeId);
  const apply = useApplySystemChange(nodeId);
  const [secs, setSecs] = useState(info?.set_seconds ? String(info.set_seconds) : "15");
  const [req, setReq] = useState<SystemChangeRequest | null>(null);
  const [ack, setAck] = useState(false);
  if (!info) return null;
  const busy = plan.isPending || apply.isPending;
  const review = (r: SystemChangeRequest | null) => { if (!r) return; setReq(r); setAck(false); apply.reset(); plan.mutate(r); };
  const tick = (on: boolean) => {
    setAck(on);
    if (!req) return;
    const r = { ...req, ack_risk: on || undefined };
    setReq(r);
    plan.mutate(r);
  };
  const typed = watchdogSetRequest(secs, false, info.max_seconds);
  const needsTick = !!plan.data?.needs_ack;
  return (
    <Card title="Watchdog">
      <p className="text-sm text-slate-300">{watchdogText(info)}</p>
      {(info.other_files?.length ?? 0) > 0 && <p className="mt-1 text-xs text-slate-400">{`Other files also set the watchdog: ${info.other_files!.join(", ")}.`}</p>}
      {netboot && <p className="mt-2 text-sm text-amber-300">This node boots from the network. A slow network root can look like a hang, so the watchdog is not offered here.</p>}
      {info.can_change && !netboot && (
        <div className="mt-3 space-y-2">
          <div className="flex flex-wrap items-end gap-3 text-sm text-slate-300">
            <label className="flex flex-col gap-1">Restart after (seconds)
              <input className="w-28 rounded border border-slate-700 bg-slate-900 px-2 py-1" inputMode="numeric" value={secs} disabled={busy} onChange={(e) => setSecs(e.target.value)} />
            </label>
            <Button variant="outline" disabled={busy || !typed} onClick={() => review(typed)}>Review</Button>
            {info.ours && <Button variant="outline" disabled={busy} onClick={() => review(watchdogRemoveRequest())}>Remove</Button>}
          </div>
          <p className="text-xs text-slate-500">{`${WATCHDOG_MIN} to ${Math.min(info.max_seconds || WATCHDOG_MAX, WATCHDOG_MAX)} seconds. It is kept across restarts.`}</p>
          {plan.error && <PlanError error={plan.error} />}
          {plan.data && (
            <>
              <ChangePlan plan={plan.data} busy={apply.isPending} blocked={needsTick && !ack} onApply={() => { if (req) apply.mutate(req); }} />
              {needsTick && !plan.data.refused && (
                <label className="mt-2 flex items-start gap-2 text-sm text-slate-300">
                  <input type="checkbox" checked={ack} disabled={busy} onChange={(e) => tick(e.target.checked)} />
                  <span>I read the warning above: a wrong setting can restart this node again and again.</span>
                </label>
              )}
            </>
          )}
          <ChangeOutcome result={apply.data} error={apply.error} />
        </div>
      )}
    </Card>
  );
}
