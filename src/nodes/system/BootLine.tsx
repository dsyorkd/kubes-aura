import { useState } from "react";
import { useApplyPower, useBootLine, useBootLineAction, usePlanTrialReboot, usePowerState, type BootLineRequest, type BootLineView as BootLineData, type BootSetting } from "@/api/hooks";
import { Button, Card, Empty, ErrorState } from "@/components/ui";
import { AgentTooOld, PlanError, PowerPlanView, PowerProgress, isAgentTooOld } from "./NodeSystem";

/** The one thing to remember before a trial boot, in plain words. */
export const TRIAL_HANG_NOTE = "If the node hangs during the trial boot, someone has to switch its power off and on. It then starts again on the old line.";

/** What to send to stage a change (where a one-time boot is available) or to make it at once (where it is not). */
export function bootRequest(view: Pick<BootLineData, "one_time">, s: BootSetting, value: string, remove: boolean, ack: boolean, dryRun: boolean): BootLineRequest | null {
  const v = value.trim();
  if ((!remove || s.id === "console") && !v) return null; // a console is taken out by naming it
  return {
    action: view.one_time ? "stage" : "set_permanent", setting: s.id, value: !remove || s.id === "console" ? v : undefined, remove: remove || undefined,
    // Without a one-time boot the person always has to accept that a bad line may need repair by hand.
    ack_risk: ack || undefined, dry_run: dryRun || undefined,
  };
}

/** Whether the acknowledgement is needed: an extra-risk setting, or any change made at once. */
export function bootNeedsAck(view: Pick<BootLineData, "one_time">, s: BootSetting): boolean {
  return !!s.extra_yes || !view.one_time;
}

const STATE_TEXT: Record<string, string> = {
  none: "Nothing is staged.",
  staged: "A change is staged. It has not been tried yet.",
  waiting: "The trial boot is under way. The page will update when the node is back.",
  worked: "The node came back on the new line. You can keep it.",
  not_applied: "The node came back, but not on the new line. Nothing was changed for good.",
  changed: "A change was made. The line from before it is kept so it can be put back.",
};

/** How long a node is given to come back from a trial boot before the page stops saying it is restarting. */
export const RESTART_LIMIT_MS = 5 * 60_000;

/**
 * True while a trial boot is under way and the node cannot be reached: it is restarting, which is not an error.
 * The last good answer is kept by the query, so its state says a trial boot was started and when it was read. After
 * the limit the node is not called restarting any more.
 */
export function nodeIsRestarting(state: string | undefined, error: unknown, answeredAt = 0, now = Date.now()): boolean {
  return !!error && state === "waiting" && now - answeredAt < RESTART_LIMIT_MS;
}

/** Whether the page keeps asking: only while a trial boot is under way and the limit has not passed. */
export function keepAsking(state: string | undefined, answeredAt: number, now = Date.now()): boolean {
  return state === "waiting" && now - answeredAt < RESTART_LIMIT_MS;
}

/** Shown in place of an error box while a node restarts for a trial boot. */
export function RestartingNote() {
  return <p className="rounded-md bg-sky-400/10 p-2 text-sm text-sky-200 ring-1 ring-inset ring-sky-400/30" role="status">The node is restarting for the trial boot. This page checks again every few seconds and updates when it is back.</p>;
}

/** Shown when the node has not come back within the limit. */
export function NotBackNote() {
  return <p className="rounded-md bg-amber-400/10 p-2 text-sm text-amber-300 ring-1 ring-inset ring-amber-400/30" role="alert">The node did not come back from the trial boot within five minutes. Check it with its console, or switch its power off and on. A trial boot that does not finish goes back to the old setting by itself at the next start.</p>;
}

export function bootStateText(v: BootLineData): string { return STATE_TEXT[v.state ?? "none"] ?? ""; }

function SettingRow({ view, s, onPreview, busy }: { view: BootLineData; s: BootSetting; onPreview: (r: BootLineRequest) => void; busy: boolean }) {
  const [value, setValue] = useState("");
  const [ack, setAck] = useState(false);
  const needsAck = bootNeedsAck(view, s);
  const shown = (s.in_file ?? "") !== (s.running ?? "") ? `now ${s.running || "not set"}, in the line for the next start ${s.in_file || "not set"}` : `now ${s.running || "not set"}`;
  return (
    <li className="border-b border-slate-800 py-3 last:border-0">
      <p className="font-mono text-sm text-slate-100">{s.id}</p>
      <p className="text-sm text-slate-300">{s.description}</p>
      <p className="text-sm text-slate-400">{shown}.{s.range ? ` Allowed: ${s.range}.` : ""}</p>
      {s.risk && <p className="text-sm text-amber-300">{s.risk}</p>}
      {!s.offered ? <p className="text-sm text-slate-500" data-testid="not-offered">Not offered here: {s.not_offered}</p> : (
        <div className="mt-2 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <input aria-label={`New value for ${s.id}`} value={value} onChange={(e) => { setValue(e.target.value); setAck(false); }} placeholder="new value"
              className="w-40 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-slate-100" />
            <Button disabled={busy || !bootRequest(view, s, value, false, ack, true) || (needsAck && !ack)} onClick={() => { const r = bootRequest(view, s, value, false, ack, true); if (r) { onPreview(r); setAck(false); } }}>Review</Button>
            {s.in_file && <Button variant="outline" disabled={busy || (needsAck && !ack) || !bootRequest(view, s, value, true, ack, true)} onClick={() => { const r = bootRequest(view, s, value, true, ack, true); if (r) { onPreview(r); setAck(false); } }}>Take out</Button>}
          </div>
          {needsAck && (
            <label className="flex items-start gap-2 text-sm text-slate-300">
              <input type="checkbox" className="mt-1" checked={ack} onChange={(e) => setAck(e.target.checked)} />
              {view.one_time ? "I read the warning above and accept it." : "I understand this node cannot try the change first: if the new line stops it from starting, it has to be repaired by hand."}
            </label>
          )}
        </div>
      )}
    </li>
  );
}

/** A dry run's answer: the line before and after, and what to know. Applying sends the same request without dry_run. */
export function BootPreview({ before, after, warnings, oneTime, busy, onApply, onCancel }: { before?: string; after?: string; warnings?: string[]; oneTime: boolean; busy: boolean; onApply: () => void; onCancel: () => void }) {
  return (
    <div className="mt-3 space-y-2 rounded-lg border border-slate-600 bg-slate-950/60 p-3 text-sm" role="group" aria-label="Review the change">
      <p className="text-slate-500">The line before:</p><pre className="whitespace-pre-wrap text-xs text-slate-300">{before}</pre>
      <p className="text-slate-500">The line after:</p><pre className="whitespace-pre-wrap text-xs text-slate-100">{after}</pre>
      {(warnings ?? []).map((w) => <p key={w} className="text-amber-300">{w}</p>)}
      <p className="text-slate-300">{oneTime ? "This stages the change. Nothing restarts and the old line stays the default until you try it and keep it." : "This node cannot try a change first, so the change is made now and takes effect at the next restart."}</p>
      <div className="flex gap-2">
        <Button disabled={busy} onClick={onApply}>{oneTime ? "Stage the change" : "Change the line now"}</Button>
        <Button variant="outline" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

export function BootLineView({ nodeId, view }: { nodeId: number; view: BootLineData }) {
  const act = useBootLineAction(nodeId);
  const plan = usePlanTrialReboot(nodeId);
  const reboot = useApplyPower(nodeId);
  const power = usePowerState(nodeId);
  const [pending, setPending] = useState<BootLineRequest | null>(null);
  const [preview, setPreview] = useState<BootLineData | null>(null);
  const supported = !!view.loader;
  const state = view.state ?? "none";
  const run = (r: BootLineRequest) => { act.reset(); act.mutate(r); };
  const askPreview = (r: BootLineRequest) => { setPending(r); act.mutate(r, { onSuccess: (v) => setPreview(v) }); };
  const apply = () => { if (!pending) return; const r = { ...pending, dry_run: undefined }; setPreview(null); setPending(null); run(r); };
  return (
    <div className="space-y-4">
      <Card title="Kernel command line">
        <p className="text-sm text-slate-400">The options the node starts its kernel with. A wrong line can stop a node from starting, so a change is tried for one boot first, and kept only after the node is back and shows it.</p>
        <p className="mt-2 text-sm text-slate-300"><span className="text-slate-500">Running with:</span></p>
        <pre className="whitespace-pre-wrap text-xs text-slate-200" data-testid="running-line">{view.running_line || "unknown"}</pre>
        {supported && <><p className="mt-2 text-sm text-slate-500">The line for the next start ({view.loader === "raspberrypi" ? "cmdline.txt" : "GRUB"}):</p>
          <pre className="whitespace-pre-wrap text-xs text-slate-200">{view.file_line}</pre></>}
        {view.unsupported && <p className="mt-2 text-sm text-amber-300" data-testid="unsupported">{view.unsupported}</p>}
        {supported && !view.one_time && <p className="mt-2 text-sm text-amber-300" data-testid="no-one-time">No one-time boot here: {view.one_time_note}. A change is made at once, a backup of the old line is kept, and mitigations and console are not offered.</p>}
        {(view.warnings ?? []).filter((w) => !w.startsWith("No one-time boot")).map((w) => <p key={w} className="mt-2 text-sm text-amber-300">{w}</p>)}
      </Card>

      {supported && (
        <Card title="Trial and keep">
          <p className="text-sm text-slate-200" data-testid="boot-state">{bootStateText(view)}</p>
          {view.staged_line && <><p className="mt-2 text-sm text-slate-500">Staged line:</p><pre className="whitespace-pre-wrap text-xs text-slate-100">{view.staged_line}</pre></>}
          {state === "staged" || state === "not_applied" ? (
            <div className="mt-3 space-y-2">
              <p className="text-sm text-amber-300" data-testid="hang-note">{TRIAL_HANG_NOTE}</p>
              <div className="flex gap-2">
                <Button disabled={plan.isPending || reboot.isPending} onClick={() => { reboot.reset(); plan.mutate(); }}>Try it with one reboot…</Button>
                <Button variant="outline" disabled={act.isPending} onClick={() => run({ action: "discard" })}>Discard the staged change</Button>
              </div>
              {plan.error && <PlanError error={plan.error} />}
              {plan.data && !reboot.isSuccess && <PowerPlanView key={plan.data.digest} plan={plan.data} busy={reboot.isPending} onApply={(r) => reboot.mutate(r)} />}
            </div>
          ) : null}
          {state === "waiting" && power.data && <PowerProgress state={power.data} />}
          {state === "worked" && (
            <div className="mt-3 flex gap-2">
              <Button disabled={act.isPending} onClick={() => run({ action: "make_permanent" })}>Keep the new line</Button>
              <Button variant="outline" disabled={act.isPending} onClick={() => run({ action: "discard" })}>Discard it</Button>
            </div>
          )}
          {state === "waiting" && <div className="mt-3"><Button variant="outline" disabled={act.isPending} onClick={() => run({ action: "discard" })}>Discard it</Button></div>}
          {state === "changed" && (
            <div className="mt-3 space-y-2">
              <p className="text-sm text-slate-500">The line before the change:</p><pre className="whitespace-pre-wrap text-xs text-slate-100">{view.backup_line}</pre>
              {view.restore_help && <pre className="whitespace-pre-wrap text-xs text-slate-300" data-testid="restore-help">{view.restore_help}</pre>}
              <Button variant="outline" disabled={act.isPending} onClick={() => run({ action: "restore_backup" })}>Put the old line back</Button>
            </div>
          )}
          {reboot.error && <ErrorState error={reboot.error} />}
          {act.error && <PlanError error={act.error} />}
        </Card>
      )}

      {supported && state !== "waiting" && state !== "worked" && (
        <Card title="Settings">
          <ul>{(view.settings ?? []).map((s) => <SettingRow key={s.id} view={view} s={s} busy={act.isPending} onPreview={askPreview} />)}</ul>
          {preview && pending && <BootPreview before={preview.before} after={preview.after} warnings={preview.warnings} oneTime={!!view.one_time} busy={act.isPending} onApply={apply} onCancel={() => { setPreview(null); setPending(null); }} />}
        </Card>
      )}
    </div>
  );
}

export function BootLineCard({ nodeId }: { nodeId: number }) {
  const q = useBootLine(nodeId);
  if (q.isLoading) return <Card title="Kernel command line"><Empty>Reading the kernel command line…</Empty></Card>;
  if (isAgentTooOld(q.error)) return <AgentTooOld />;
  if (q.data && nodeIsRestarting(q.data.state, q.error, q.dataUpdatedAt)) return <Card title="Kernel command line"><RestartingNote /></Card>;
  if (q.data && q.error && q.data.state === "waiting") return <Card title="Kernel command line"><NotBackNote /><ErrorState error={q.error} /></Card>;
  if (q.error || !q.data) return <Card title="Kernel command line"><ErrorState error={q.error ?? new Error("No answer")} /></Card>;
  return <BootLineView nodeId={nodeId} view={q.data} />;
}
