import { useState } from "react";
import { useApplySystemChange, usePlanSystemChange, type JournalInfo, type SystemChangeRequest } from "@/api/hooks";
import { Button, Card } from "@/components/ui";
import { ChangeOutcome, ChangePlan, PlanError } from "./NodeSystem";

const MIN_MB = 16, MAX_MB = 1048576, MAX_DAYS = 3650;

/** A whole number typed in a box, or null when it is empty, not a number, or out of range. Empty means "leave it". */
function whole(text: string, min: number, max: number): number | null | undefined {
  const t = text.trim();
  if (t === "") return null;
  if (!/^[0-9]{1,8}$/.test(t)) return undefined;
  const n = Number(t);
  return n >= min && n <= max ? n : undefined;
}

/** The request for the limits typed in, or null when they are not usable (nothing set, or a value out of range). */
export function limitsRequest(mb: string, days: string, ackRisk = false): SystemChangeRequest | null {
  const m = whole(mb, MIN_MB, MAX_MB), d = whole(days, 1, MAX_DAYS);
  if (m === undefined || d === undefined || (m === null && d === null)) return null;
  return { kind: "journald", journald_action: "set_limits", journald_max_use_mb: m ?? undefined, journald_max_age_days: d ?? undefined, ack_risk: ackRisk || undefined };
}

export const clearLimitsRequest = (): SystemChangeRequest => ({ kind: "journald", journald_action: "clear_limits" });

/** What the journal takes now, in words. */
export function journalSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return "unknown";
  const mb = bytes / (1 << 20);
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
}

/** The limits set from the page, in words. */
export function limitsText(info: JournalInfo): string {
  if (!info.ours) return "none set from here";
  const parts = [info.max_use_mb ? `at most ${info.max_use_mb} MB` : "", info.max_age_days ? `nothing older than ${info.max_age_days} days` : ""].filter(Boolean);
  return parts.join(", ") || "none set from here";
}

/** The journal's size and the limits that cap it, with the review of a change below. Entries over a limit are deleted for good. */
export function JournalCard({ nodeId, info }: { nodeId: number; info: JournalInfo }) {
  const plan = usePlanSystemChange(nodeId);
  const apply = useApplySystemChange(nodeId);
  const [mb, setMb] = useState(info.max_use_mb ? String(info.max_use_mb) : "");
  const [days, setDays] = useState(info.max_age_days ? String(info.max_age_days) : "");
  const [req, setReq] = useState<SystemChangeRequest | null>(null);
  const [ack, setAck] = useState(false);
  const busy = plan.isPending || apply.isPending;
  const review = (r: SystemChangeRequest | null) => { if (!r) return; setReq(r); setAck(false); apply.reset(); plan.mutate(r); };
  const tick = (on: boolean) => {
    setAck(on);
    const r = limitsRequest(mb, days, on);
    if (!r) return;
    setReq(r);
    plan.mutate(r);
  };
  const needsTick = !!plan.data?.needs_ack;
  const typed = limitsRequest(mb, days);
  return (
    <Card title="Journal size">
      <p className="text-sm text-slate-300">{`The system journal takes ${journalSize(info.disk_bytes)}${info.persistent ? "" : " (kept in memory, lost at a restart)"}. Limits set from here: ${limitsText(info)}.`}</p>
      {(info.other_files?.length ?? 0) > 0 && <p className="mt-1 text-xs text-slate-400">{`Other files also set journal limits: ${info.other_files!.join(", ")}.`}</p>}
      {!info.can_change ? <p className="mt-2 text-sm text-slate-400">This node has no systemd journal that can be limited from here.</p> : (
        <div className="mt-3 space-y-2">
          <div className="flex flex-wrap items-end gap-3 text-sm text-slate-300">
            <label className="flex flex-col gap-1">Most disk (MB)
              <input className="w-32 rounded border border-slate-700 bg-slate-900 px-2 py-1" inputMode="numeric" value={mb} disabled={busy} onChange={(e) => setMb(e.target.value)} placeholder="no change" />
            </label>
            <label className="flex flex-col gap-1">Oldest entry (days)
              <input className="w-32 rounded border border-slate-700 bg-slate-900 px-2 py-1" inputMode="numeric" value={days} disabled={busy} onChange={(e) => setDays(e.target.value)} placeholder="no change" />
            </label>
            <Button variant="outline" disabled={busy || !typed} onClick={() => review(typed)}>Review these limits</Button>
            {info.ours && <Button variant="outline" disabled={busy} onClick={() => review(clearLimitsRequest())}>Remove the limits</Button>}
          </div>
          <p className="text-xs text-slate-500">{`Size ${MIN_MB} to ${MAX_MB} MB, age 1 to ${MAX_DAYS} days. Leave a box empty to set only the other.`}</p>
          {plan.error && <PlanError error={plan.error} />}
          {plan.data && (
            <>
              <ChangePlan plan={plan.data} busy={apply.isPending} blocked={needsTick && !ack} onApply={() => { if (req) apply.mutate(req); }} />
              {needsTick && !plan.data.refused && (
                <label className="mt-2 flex items-start gap-2 text-sm text-slate-300">
                  <input type="checkbox" checked={ack} disabled={busy} onChange={(e) => tick(e.target.checked)} />
                  <span>I read the warning above: log entries over the limit are deleted for good, and putting the old limit back does not bring them back.</span>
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
