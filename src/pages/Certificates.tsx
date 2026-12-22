import { CheckCircle2, Download } from "lucide-react";
import { useCa, useCaMutations, useCertRequests } from "@/certs/hooks";
import { Button, Card, Empty, ErrorState, Loading, StatusBadge, fmtTime } from "@/components/ui";
import type { CertRequest } from "@/api/types";

/**
 * The fleet's own certificate authority: create it, check its fingerprint, and
 * approve or deny the certificates nodes and services ask for. Nothing is signed
 * until an admin approves it here.
 */
export default function Certificates() {
  const ca = useCa();
  if (ca.isLoading) return <Loading />;
  if (ca.error || !ca.data) return <ErrorState error={ca.error} />;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="aurora-text text-3xl font-bold">Certificates</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-400">
          Pi Controller can be its own certificate authority, so your nodes and services get HTTPS certificates you control, with no
          outside service. A certificate is only signed after you approve its request below.
        </p>
      </div>
      <AuthorityCard exists={ca.data.exists} fingerprint={ca.data.fingerprint} />
      {ca.data.exists && <Requests />}
    </div>
  );
}

function AuthorityCard({ exists, fingerprint }: { exists: boolean; fingerprint?: string }) {
  const { create } = useCaMutations();
  if (!exists) {
    return (
      <Card title="1. Create your authority">
        <p className="text-sm text-slate-300">This makes a root certificate and key on this node. The key never leaves your nodes.</p>
        <Button className="mt-3" onClick={() => create.mutate()} disabled={create.isPending}>Create certificate authority</Button>
        {create.error && <p role="alert" className="mt-2 text-sm text-rose-300">{(create.error as Error).message}</p>}
      </Card>
    );
  }
  return (
    <Card title="Your certificate authority">
      <p className="flex items-center gap-2 text-sm text-emerald-300"><CheckCircle2 className="h-4 w-4" /> Ready.</p>
      <p className="mt-2 text-xs text-slate-400">Fingerprint (SHA-256). Compare it before you trust the certificate on a device.</p>
      <p className="mt-1 break-all font-mono text-xs text-slate-200">{fingerprint}</p>
      <a className="mt-3 inline-flex items-center gap-2 text-sm underline" href="/api/v1/ca/certificate" download>
        <Download className="h-4 w-4" /> Download the CA certificate
      </a>
    </Card>
  );
}

function Requests() {
  const q = useCertRequests(true);
  const { approve, deny } = useCaMutations();
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorState error={q.error} />;
  const rows = q.data.requests;
  const err = (approve.error ?? deny.error) as Error | null;
  return (
    <Card title="Certificate requests">
      {rows.length === 0 ? <Empty>No requests yet. Nodes and services will show up here when they ask for a certificate.</Empty> : (
        <ul className="divide-y divide-slate-700/60">
          {rows.map((r) => <RequestRow key={r.id} r={r} busy={approve.isPending || deny.isPending} onApprove={() => approve.mutate(r.id)} onDeny={() => deny.mutate(r.id)} />)}
        </ul>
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
