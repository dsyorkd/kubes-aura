import { useState } from "react";
import { useApplySystemChange, useLocale, usePlanSystemChange, type LocaleResponse, type SystemChangeRequest } from "@/api/hooks";
import { Button, Card, Empty, ErrorState } from "@/components/ui";
import { ChangeOutcome, ChangePlan, PlanError, isAgentTooOld } from "./NodeSystem";

/** What to send to set the system language. Nothing is sent for a blank choice. */
export function localeRequest(name: string): SystemChangeRequest | null {
  const n = name.trim();
  return n ? { kind: "locale", locale_action: "set_locale", locale_name: n } : null;
}

/** What to send to set the console keyboard layout. */
export function keymapRequest(name: string): SystemChangeRequest | null {
  const n = name.trim();
  return n ? { kind: "locale", locale_action: "set_keymap", locale_name: n } : null;
}

/** The value shown for a setting the node has not set. */
export function setting(v?: string): string {
  return v ? v : "not set";
}

export function LocaleView({ nodeId, data }: { nodeId: number; data: LocaleResponse }) {
  const plan = usePlanSystemChange(nodeId);
  const apply = useApplySystemChange(nodeId);
  const [req, setReq] = useState<SystemChangeRequest | null>(null);
  const [lang, setLang] = useState("");
  const [keymap, setKeymap] = useState("");
  const start = (r: SystemChangeRequest | null) => { if (!r) return; setReq(r); apply.reset(); plan.mutate(r); };
  const field = "rounded border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-slate-100";
  const busy = plan.isPending || apply.isPending;
  const canKeymap = data.can_change_keymap === true;
  return (
    <div className="space-y-4">
      <Card title="Language and keyboard">
        {(data.warnings ?? []).map((w) => <p key={w} className="text-sm text-amber-300">{w}</p>)}
        {data.known === false ? <Empty>This node's language and keyboard could not be read.</Empty> : (
          <dl className="grid grid-cols-[10rem_1fr] gap-y-1 text-sm">
            <dt className="text-slate-400">System language</dt><dd className="font-mono text-slate-100">{setting(data.lang)}</dd>
            <dt className="text-slate-400">Console keyboard</dt><dd className="font-mono text-slate-100">{setting(data.keymap)}</dd>
            {data.x11_layout && <><dt className="text-slate-400">Desktop layout</dt><dd className="font-mono text-slate-100">{data.x11_layout} <span className="text-xs text-slate-500">(shown only)</span></dd></>}
          </dl>
        )}
        {plan.error && <PlanError error={plan.error} />}
        {plan.data && <ChangePlan plan={plan.data} busy={apply.isPending} onApply={() => { if (req) apply.mutate(req); }} />}
        <ChangeOutcome result={apply.data} error={apply.error} />
      </Card>
      {data.known !== false && data.can_change !== false && (
        <Card title="Change the language">
          {(data.locales?.length ?? 0) === 0 ? <Empty>No languages are generated on this node.</Empty> : (
            <div className="flex flex-wrap items-center gap-2">
              <select aria-label="Language" value={lang} onChange={(e) => setLang(e.target.value)} className={field}>
                <option value="">choose a language</option>
                {data.locales!.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
              <Button disabled={busy || !localeRequest(lang)} onClick={() => start(localeRequest(lang))}>Review</Button>
            </div>
          )}
          <p className="mt-2 text-xs text-slate-500">Only languages already generated on the node are listed.</p>
        </Card>
      )}
      {data.known !== false && data.can_change !== false && canKeymap && (
        <Card title="Change the console keyboard">
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Keyboard layout" value={keymap} onChange={(e) => setKeymap(e.target.value)} className={field}>
              <option value="">choose a layout</option>
              {(data.keymaps ?? []).map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
            <Button disabled={busy || !keymapRequest(keymap)} onClick={() => start(keymapRequest(keymap))}>Review</Button>
          </div>
          <p className="mt-2 text-xs text-slate-500">This is the layout of the node's own screen and keyboard. It does not change how keys are read over SSH.</p>
        </Card>
      )}
      {data.truncated && <p className="text-xs text-slate-500">The lists were cut short.</p>}
    </div>
  );
}

export function LocaleCard({ nodeId }: { nodeId: number }) {
  const q = useLocale(nodeId);
  if (q.isLoading) return <Card title="Language and keyboard"><Empty>Reading the language and keyboard…</Empty></Card>;
  if (isAgentTooOld(q.error)) return null; // the other cards on this page already say the agent is old
  if (q.error || !q.data) return <Card title="Language and keyboard"><ErrorState error={q.error ?? new Error("No answer")} /></Card>;
  return <LocaleView nodeId={nodeId} data={q.data} />;
}
