import { useState } from "react";
import { useApplyPower, usePiConfig, usePiConfigAction, usePlanTrialReboot, usePowerState, type PiConfigRequest, type PiConfigSetting, type PiConfigView as PiConfigData } from "@/api/hooks";
import { Button, Card, Empty, ErrorState } from "@/components/ui";
import { PlanError, PowerPlanView, PowerProgress, isAgentTooOld } from "./NodeSystem";
import { NotBackNote, RestartingNote, TRIAL_HANG_NOTE, nodeIsRestarting } from "./BootLine";

const STATE_TEXT: Record<string, string> = {
  none: "Nothing is staged.",
  staged: "A change is staged. It has not been tried yet.",
  waiting: "The trial boot is under way. The page will update when the node is back.",
  worked: "The node came back from the trial boot. You can keep the change.",
  not_applied: "The node came back, but not from a trial boot with the change. Nothing was changed for good.",
  changed: "A change was made. The file from before it is kept so it can be put back.",
};

export function piConfigStateText(v: PiConfigData): string { return STATE_TEXT[v.state ?? "none"] ?? ""; }

/** The value a button sets: the opposite of what the file says now. Nothing can be set where the file says "conditional". */
export function piConfigNext(s: PiConfigSetting): "on" | "off" | null {
  if (s.file === "conditional") return null;
  return s.file === "on" ? "off" : "on";
}

/** What to send to stage a change (where a one-time boot is available) or to make it at once (where it is not). */
export function piConfigRequest(view: Pick<PiConfigData, "one_time">, s: PiConfigSetting, ack: boolean, dryRun: boolean): PiConfigRequest | null {
  const value = piConfigNext(s);
  if (!value) return null;
  return { action: view.one_time ? "stage" : "set_permanent", setting: s.id, value, ack_risk: ack || undefined, dry_run: dryRun || undefined };
}

/** Whether the person has to tick a box: an extra-risk setting, or any change made at once. */
export function piConfigNeedsAck(view: Pick<PiConfigData, "one_time">, s: PiConfigSetting): boolean { return !!s.risk || !view.one_time; }

/** What the running system shows, in words, next to what the file says. */
export function piConfigStanding(s: PiConfigSetting): string {
  const file = s.file === "conditional" ? "set for certain models only" : `${s.file ?? "off"} in the file`;
  const running = s.running === "yes" ? "in use now" : s.running === "no" ? "not in use now" : "whether it is in use now is not known";
  return `${file}, ${running}`;
}

function Row({ view, s, busy, onPreview }: { view: PiConfigData; s: PiConfigSetting; busy: boolean; onPreview: (r: PiConfigRequest) => void }) {
  const [ack, setAck] = useState(false);
  const next = piConfigNext(s);
  const needs = piConfigNeedsAck(view, s);
  const req = piConfigRequest(view, s, ack, true);
  return (
    <li className="border-b border-slate-800 py-3 last:border-0">
      <p className="font-mono text-sm text-slate-100">{s.id}</p>
      {s.description && <p className="text-sm text-slate-300">{s.description}</p>}
      <p className="text-sm text-slate-400">{piConfigStanding(s)}.</p>
      {s.risk && <p className="text-sm text-amber-300">{s.risk}</p>}
      {s.note && <p className="text-sm text-slate-500" data-testid="note">{s.note}</p>}
      {next && (
        <div className="mt-2 space-y-2">
          <Button disabled={busy || !req || (needs && !ack)} onClick={() => { if (req) { onPreview(req); setAck(false); } }}>Review turning it {next}</Button>
          {needs && (
            <label className="flex items-start gap-2 text-sm text-slate-300">
              <input type="checkbox" className="mt-1" checked={ack} onChange={(e) => setAck(e.target.checked)} />
              {view.one_time ? "I read the warning above and accept it." : "I understand this node cannot try the change first: if the new setting stops it from starting, config.txt has to be repaired by hand."}
            </label>
          )}
        </div>
      )}
    </li>
  );
}

/** A dry run's answer: the lines that would change. Applying sends the same request without dry_run. */
export function PiConfigPreview({ diff, warnings, oneTime, busy, onApply, onCancel }: { diff?: string[]; warnings?: string[]; oneTime: boolean; busy: boolean; onApply: () => void; onCancel: () => void }) {
  return (
    <div className="mt-3 space-y-2 rounded-lg border border-slate-600 bg-slate-950/60 p-3 text-sm" role="group" aria-label="Review the change">
      <p className="text-slate-500">What changes in config.txt:</p>
      <pre className="whitespace-pre-wrap text-xs text-slate-100" data-testid="diff">{(diff ?? []).join("\n") || "nothing"}</pre>
      {(warnings ?? []).map((w) => <p key={w} className="text-amber-300">{w}</p>)}
      <p className="text-slate-300">{oneTime ? "This stages the change. Nothing restarts and config.txt stays as it is until you try it and keep it." : "This node cannot try a change first, so config.txt is changed now and takes effect at the next restart."}</p>
      <div className="flex gap-2">
        <Button disabled={busy} onClick={onApply}>{oneTime ? "Stage the change" : "Change config.txt now"}</Button>
        <Button variant="outline" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

export function PiConfigView({ nodeId, view }: { nodeId: number; view: PiConfigData }) {
  const act = usePiConfigAction(nodeId);
  const plan = usePlanTrialReboot(nodeId);
  const reboot = useApplyPower(nodeId);
  const power = usePowerState(nodeId);
  const [pending, setPending] = useState<PiConfigRequest | null>(null);
  const [preview, setPreview] = useState<PiConfigData | null>(null);
  const state = view.state ?? "none";
  const run = (r: PiConfigRequest) => { act.reset(); act.mutate(r); };
  const askPreview = (r: PiConfigRequest) => { setPending(r); act.mutate(r, { onSuccess: (v) => setPreview(v) }); };
  const apply = () => { if (!pending) return; const r = { ...pending, dry_run: undefined }; setPreview(null); setPending(null); run(r); };
  return (
    <div className="space-y-4">
      <Card title="Raspberry Pi hardware settings">
        <p className="text-sm text-slate-400">Settings for the buses and ports on a Raspberry Pi, kept in {view.path || "config.txt"}. A wrong setting can stop a node from starting, so a change is tried for one boot first, and kept only after the node is back from it.</p>
        {view.unsupported && <p className="mt-2 text-sm text-amber-300" data-testid="unsupported">{view.unsupported}</p>}
        {view.path && !view.one_time && <p className="mt-2 text-sm text-amber-300" data-testid="no-one-time">No one-time boot here: {view.one_time_note}. A change is made at once and a backup of config.txt is kept.</p>}
        {(view.warnings ?? []).map((w) => <p key={w} className="mt-2 text-sm text-amber-300">{w}</p>)}
      </Card>

      {view.supported && (
        <Card title="Trial and keep">
          <p className="text-sm text-slate-200" data-testid="piconfig-state">{piConfigStateText(view)}</p>
          {state !== "none" && state !== "changed" && view.staged_setting && <p className="mt-1 text-sm text-slate-400">Staged: {view.staged_setting} {view.staged_value}.</p>}
          {(view.diff?.length ?? 0) > 0 && state !== "none" && <pre className="mt-2 whitespace-pre-wrap text-xs text-slate-100">{view.diff!.join("\n")}</pre>}
          {(state === "staged" || state === "not_applied") && (
            <div className="mt-3 space-y-2">
              <p className="text-sm text-amber-300" data-testid="hang-note">{TRIAL_HANG_NOTE.replace("the old line", "the old settings")}</p>
              <div className="flex gap-2">
                <Button disabled={plan.isPending || reboot.isPending} onClick={() => { reboot.reset(); plan.mutate(); }}>Try it with one reboot…</Button>
                <Button variant="outline" disabled={act.isPending} onClick={() => run({ action: "discard" })}>Discard the staged change</Button>
              </div>
              {plan.error && <PlanError error={plan.error} />}
              {plan.data && !reboot.isSuccess && <PowerPlanView key={plan.data.digest} plan={plan.data} busy={reboot.isPending} onApply={(r) => reboot.mutate(r)} />}
            </div>
          )}
          {state === "waiting" && power.data && <PowerProgress state={power.data} />}
          {state === "waiting" && <div className="mt-3"><Button variant="outline" disabled={act.isPending} onClick={() => run({ action: "discard" })}>Discard it</Button></div>}
          {state === "worked" && (
            <div className="mt-3 flex gap-2">
              <Button disabled={act.isPending} onClick={() => run({ action: "make_permanent" })}>Keep the change</Button>
              <Button variant="outline" disabled={act.isPending} onClick={() => run({ action: "discard" })}>Discard it</Button>
            </div>
          )}
          {state === "changed" && view.restore_help && <pre className="mt-3 whitespace-pre-wrap text-xs text-slate-300" data-testid="restore-help">{view.restore_help}</pre>}
          {reboot.error && <ErrorState error={reboot.error} />}
          {act.error && <PlanError error={act.error} />}
        </Card>
      )}

      {view.supported && state !== "waiting" && state !== "worked" && (
        <Card title="Settings">
          <ul>{(view.settings ?? []).map((s) => <Row key={s.id} view={view} s={s} busy={act.isPending} onPreview={askPreview} />)}</ul>
          {preview && pending && <PiConfigPreview diff={preview.diff} warnings={preview.warnings} oneTime={!!view.one_time} busy={act.isPending} onApply={apply} onCancel={() => { setPreview(null); setPending(null); }} />}
        </Card>
      )}
    </div>
  );
}

/** Shown only on a Raspberry Pi: another kind of node has no config.txt, and saying so on every page would be noise. */
export function PiConfigCard({ nodeId }: { nodeId: number }) {
  const q = usePiConfig(nodeId);
  if (q.isLoading) return <Card title="Raspberry Pi hardware settings"><Empty>Reading config.txt…</Empty></Card>;
  if (isAgentTooOld(q.error)) return null; // the kernel command line card above already says the agent is old
  if (q.data && nodeIsRestarting(q.data.state, q.error, q.dataUpdatedAt)) return <Card title="Raspberry Pi hardware settings"><RestartingNote /></Card>;
  if (q.data && q.error && q.data.state === "waiting") return <Card title="Raspberry Pi hardware settings"><NotBackNote /><ErrorState error={q.error} /></Card>;
  if (q.error || !q.data) return <Card title="Raspberry Pi hardware settings"><ErrorState error={q.error ?? new Error("No answer")} /></Card>;
  if (!q.data.supported && /not a Raspberry Pi/i.test(q.data.unsupported ?? "")) return null;
  return <PiConfigView nodeId={nodeId} view={q.data} />;
}
