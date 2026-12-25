import { useReducer } from "react";
import { useApplySystemChange, useCertificates, usePlanSystemChange, type CertAnchorInfo, type CertificatesResponse, type SystemChangeRequest } from "@/api/hooks";
import { Button, Card, Empty, ErrorState } from "@/components/ui";
import { ChangeOutcome, ChangePlan, PlanError, isAgentTooOld } from "./NodeSystem";

/** What to send to trust one certificate authority. The node checks the text; this only keeps out an empty box. */
export function addCertRequest(pem: string, ack: boolean): SystemChangeRequest | null {
  const t = pem.trim();
  if (!t) return null;
  return { kind: "certificate", cert_action: "add", cert_pem: t, ack_risk: ack || undefined };
}

export function removeCertRequest(fingerprint: string): SystemChangeRequest | null {
  const f = fingerprint.trim();
  return f ? { kind: "certificate", cert_action: "remove", cert_fingerprint: f } : null;
}

/** A fingerprint in groups of two characters, as it is usually compared. */
export function groupedPrint(fp?: string): string {
  return (fp ?? "").toUpperCase().replace(/(..)(?=.)/g, "$1:");
}

/** The state of one entry in words. Missing flags are false. */
export function anchorState(a: CertAnchorInfo): string {
  if (a.problem) return a.problem;
  const parts: string[] = [];
  if (a.expired) parts.push("expired");
  if (!a.is_ca) parts.push("not marked as an authority");
  return parts.length ? parts.join(", ") : "in date";
}

/** The paste form's state. The tick belongs to the plan in front of the person: new text, a new review or an applied
 * change all start without it, so a yes given for one certificate can never go out with another. */
export interface CertForm { pem: string; req: SystemChangeRequest | null; ack: boolean }
export type CertFormAction = { type: "paste"; text: string } | { type: "review"; req: SystemChangeRequest } | { type: "tick"; on: boolean } | { type: "applied" };
export const emptyCertForm: CertForm = { pem: "", req: null, ack: false };

export function certFormReducer(s: CertForm, a: CertFormAction): CertForm {
  switch (a.type) {
    case "paste": return { pem: a.text, req: null, ack: false };
    case "review": return { ...s, req: { ...a.req, ack_risk: undefined }, ack: false };
    case "tick": return s.req ? { ...s, ack: a.on, req: { ...s.req, ack_risk: a.on || undefined } } : s;
    case "applied": return emptyCertForm;
  }
}

export function CertificatesView({ nodeId, data }: { nodeId: number; data: CertificatesResponse }) {
  const plan = usePlanSystemChange(nodeId);
  const apply = useApplySystemChange(nodeId);
  const [form, dispatch] = useReducer(certFormReducer, emptyCertForm);
  const start = (r: SystemChangeRequest | null) => { if (!r) return; apply.reset(); dispatch({ type: "review", req: r }); plan.mutate({ ...r, ack_risk: undefined }); };
  const busy = plan.isPending || apply.isPending;
  const canChange = !!data.can_change;
  const anchors = data.anchors ?? [];
  const adding = form.req?.cert_action === "add";
  return (
    <div className="space-y-4">
      <Card title="Trusted certificate authorities">
        {(data.warnings ?? []).map((w) => <p key={w} className="text-sm text-amber-300">{w}</p>)}
        {!data.known ? <Empty>This node's trusted authorities could not be read.</Empty> : (
          <>
            <p className="text-sm text-slate-400">{`${data.bundle_count ?? 0} authorities in the node's own list. Below are the ones added by hand in ${data.anchor_dir ?? "its trust folder"}.`}</p>
            {anchors.length === 0 ? <Empty>No authorities were added by hand.</Empty> : (
              <ul className="mt-2">
                {anchors.map((a, i) => (
                  <li key={`${a.file ?? i}`} className="border-b border-slate-800 py-2 text-sm last:border-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-slate-100">{a.subject || a.file}</span>
                      <span className="text-xs text-slate-400">{anchorState(a)}</span>
                      {a.ours ? <span className="text-xs text-indigo-300">added from here</span> : <span className="text-xs text-slate-500">added by someone else</span>}
                      {canChange && a.ours && a.fingerprint && <Button variant="outline" disabled={busy} onClick={() => start(removeCertRequest(a.fingerprint ?? ""))}>Stop trusting</Button>}
                    </div>
                    {a.fingerprint && <div className="break-all font-mono text-xs text-slate-500">SHA-256 {groupedPrint(a.fingerprint)}</div>}
                    {a.not_after && <div className="text-xs text-slate-500">valid until {a.not_after.slice(0, 10)} · file {a.file}</div>}
                  </li>
                ))}
              </ul>
            )}
            {data.truncated && <p className="mt-2 text-xs text-slate-500">The list was cut short.</p>}
          </>
        )}
        {plan.error && <PlanError error={plan.error} />}
        {plan.data && <ChangePlan plan={plan.data} busy={apply.isPending} blocked={adding && !form.ack} onApply={() => { if (form.req) { apply.mutate(form.req); dispatch({ type: "applied" }); plan.reset(); } }} />}
        {plan.data && adding && !plan.data.refused && (
          <label className="mt-2 flex items-center gap-2 text-sm text-amber-300">
            <input type="checkbox" checked={form.ack} disabled={busy} onChange={(e) => { const on = e.target.checked; dispatch({ type: "tick", on }); if (form.req) plan.mutate({ ...form.req, ack_risk: on || undefined }); }} /> I checked the fingerprint above and know this authority can vouch for any site on this node
          </label>
        )}
        <ChangeOutcome result={apply.data} error={apply.error} />
      </Card>
      {canChange && (
        <Card title="Trust a certificate authority">
          <p className="text-sm text-slate-400">Paste one authority certificate (PEM). You will see its fingerprint and a warning before anything is changed. Add only an authority you control or have checked.</p>
          <textarea aria-label="Certificate" value={form.pem} onChange={(e) => { dispatch({ type: "paste", text: e.target.value }); plan.reset(); }} rows={6} spellCheck={false} placeholder="a PEM certificate, from BEGIN CERTIFICATE to END CERTIFICATE" className="mt-2 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100" />
          <div className="mt-2"><Button disabled={busy || !addCertRequest(form.pem, false)} onClick={() => start(addCertRequest(form.pem, false))}>Review</Button></div>
        </Card>
      )}
    </div>
  );
}

export function CertificatesCard({ nodeId }: { nodeId: number }) {
  const q = useCertificates(nodeId);
  if (q.isLoading) return <Card title="Trusted certificate authorities"><Empty>Reading the trusted authorities…</Empty></Card>;
  if (isAgentTooOld(q.error)) return null;
  if (q.error || !q.data) return <Card title="Trusted certificate authorities"><ErrorState error={q.error ?? new Error("No answer")} /></Card>;
  return <CertificatesView nodeId={nodeId} data={q.data} />;
}
