import { useState } from "react";
import { useCaMutations, useCertRequests } from "./hooks";
import { Button, Card, Empty, ErrorState, Loading, StatusBadge, fmtTime } from "@/components/ui";
import type { CertRequest } from "@/api/types";
import { REQUEST_STATES, byAttention, requestCounts, type RequestState } from "./summary";

/** Certificate requests with a count per state as filter buttons. Approve and Deny are for requests still waiting. */
export function Requests() {
  const q = useCertRequests(true);
  const { approve, deny } = useCaMutations();
  const [state, setState] = useState<"" | RequestState>("");
  // The request being confirmed is kept as the request itself, not as a row position, so a new request arriving cannot change what is approved.
  const [confirming, setConfirming] = useState<CertRequest | null>(null);
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorState error={q.error} />;
  const rows = q.data.requests ?? [];
  const counts = requestCounts(rows);
  const shown = byAttention(rows).filter((r) => !state || r.state === state);
  const err = (approve.error ?? deny.error) as Error | null;
  return (
    <Card title="Certificate requests">
      {rows.length === 0 ? <Empty>No requests yet. Nodes and services will show up here when they ask for a certificate.</Empty> : (
        <>
          <div role="group" aria-label="Show requests" className="mb-2 inline-flex overflow-hidden rounded-md border border-slate-700">
            {([["", "All", rows.length], ...REQUEST_STATES.map((s) => [s, s[0].toUpperCase() + s.slice(1), counts[s]] as const)] as const).map(([value, label, n]) => (
              <button key={value} type="button" aria-pressed={value === state} onClick={() => setState(value as "" | RequestState)}
                className={`px-2.5 py-1 text-xs font-medium ${value === state ? "bg-cyan-500/20 text-cyan-200" : "text-slate-300 hover:bg-slate-800"}`}>{label} ({n})</button>
            ))}
          </div>
          {shown.length === 0 ? <Empty>No {state} requests.</Empty> : (
            <ul className="divide-y divide-slate-700/60">
              {shown.map((r) => <RequestRow key={r.id} r={r} busy={approve.isPending || deny.isPending} onApprove={() => setConfirming(r)} onDeny={() => deny.mutate(r.id)} />)}
            </ul>
          )}
        </>
      )}
      {confirming && (
        <div role="alertdialog" aria-label="Please confirm" className="mt-3 rounded-lg border border-slate-600 bg-slate-950/60 p-3">
          <p className="text-sm text-slate-200">
            Approve a {confirming.usage || "server and client"} certificate for <strong>{confirming.label || "Certificate request"}</strong>,
            for {[...(confirming.names ?? []), ...(confirming.ips ?? [])].join(", ") || "no names"}? It is signed at once.
          </p>
          <div className="mt-2 flex gap-2">
            <Button onClick={() => approve.mutate(confirming.id, { onSettled: () => setConfirming(null) })} disabled={approve.isPending}>Approve certificate</Button>
            <Button variant="outline" onClick={() => setConfirming(null)}>Cancel</Button>
          </div>
        </div>
      )}
      {err && <p role="alert" className="mt-2 text-sm text-rose-300">{err.message}</p>}
    </Card>
  );
}

function RequestRow({ r, busy, onApprove, onDeny }: { r: CertRequest; busy: boolean; onApprove: () => void; onDeny: () => void }) {
  const wants = [...(r.names ?? []), ...(r.ips ?? [])].join(", ");
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
      <div className="min-w-0">
        <p className="font-medium text-slate-100">{r.label || "Certificate request"} <StatusBadge status={r.state} /></p>
        <p className="break-all text-slate-400">Wants a {r.usage || "server and client"} certificate for {wants}</p>
        <p className="text-xs text-slate-500">Asked {fmtTime(r.created_at)}{r.decided_at ? `, decided ${fmtTime(r.decided_at)}` : ""}{r.reason ? `: ${r.reason}` : ""}</p>
      </div>
      {r.state === "pending" && (
        <div className="flex gap-2">
          <Button onClick={onApprove} disabled={busy}>Approve</Button>
          <Button variant="outline" onClick={onDeny} disabled={busy}>Deny</Button>
        </div>
      )}
    </li>
  );
}
