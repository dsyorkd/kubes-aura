import { CheckCircle2, Download } from "lucide-react";
import { useCa, useCaMutations, useCertRequests } from "@/certs/hooks";
import { Button, Card, Empty, ErrorState, Loading, StatusBadge, fmtTime } from "@/components/ui";
import type { CertRequest, NameLimits } from "@/api/types";
import { TrustNodes } from "@/certs/TrustNodes";
import { ServiceCerts } from "@/certs/ServiceCerts";
import { ReplaceAuthority } from "@/certs/ReplaceAuthority";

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
      <AuthorityCard exists={ca.data.exists} fingerprint={ca.data.fingerprint} limits={ca.data.name_limits} />
      {ca.data.exists && <TrustCard />}
      {ca.data.exists && <TrustNodes />}
      {ca.data.exists && <ServiceCerts />}
      {ca.data.exists && <Requests />}
      {ca.data.exists && <ReplaceAuthority />}
    </div>
  );
}

function AuthorityCard({ exists, fingerprint, limits }: { exists: boolean; fingerprint?: string; limits?: NameLimits }) {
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
      {limits && <NameLimitsNote limits={limits} />}
    </Card>
  );
}

/**
 * What the authority may sign for. With limits, a stolen key still cannot make a certificate for a public site; without
 * them it could, for any device that trusts the authority, so the page says so and what to do.
 */
function NameLimitsNote({ limits }: { limits: NameLimits }) {
  if (!limits.limited) {
    return (
      <p role="alert" className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
        This authority has no limits on the names it can sign. If its key were ever stolen, it could be used to make a certificate for any website that
        a device trusting it would accept. Replace it with a new one that has limits (see Replace the authority below); until then, keep its key safe and trust it on few devices.
      </p>
    );
  }
  return (
    <div className="mt-3 text-xs text-slate-400">
      <p>Limits: this authority can only sign for private and local names, so a stolen key could not be used for a public website.</p>
      <p className="mt-1 break-words text-slate-500">Names under {(limits.domains ?? []).join(", ")}; addresses in {(limits.ranges ?? []).join(", ")}.</p>
    </div>
  );
}

const CA_URL = "/api/v1/ca/certificate";

interface Device { name: string; format: string; label: string; steps: string }

/** What to download and do on each kind of device. The downloads are public, so any device on the network can fetch them. */
export const DEVICES: Device[] = [
  { name: "iPhone, iPad and Mac", format: "mobileconfig", label: "Download profile",
    steps: "Open the file, then Settings, Profile Downloaded, Install. Then Settings, General, About, Certificate Trust Settings, and switch on Pi Controller CA. It says Not Verified because it is not signed by Apple. Check the fingerprint above." },
  { name: "Windows", format: "der", label: "Download .cer",
    steps: "Double-click the file, Install Certificate, Local Machine, then place it in Trusted Root Certification Authorities." },
  { name: "Android", format: "der", label: "Download .cer",
    steps: "Settings, Security, Encryption and credentials, Install a certificate, CA certificate. The path differs a little between phones." },
  { name: "Linux and other tools", format: "pem", label: "Download .crt",
    steps: "On a node, run sudo pi ca trust with this controller's address and the fingerprint above. Elsewhere, copy the file to /usr/local/share/ca-certificates and run sudo update-ca-certificates. Firefox keeps its own list: Settings, Privacy and Security, View Certificates, Authorities, Import." },
  { name: "Services (Grafana, Prometheus, curl)", format: "chain", label: "Download CA file",
    steps: "Use this as the service's CA file, for example tls_ca_file or curl --cacert, so it trusts certificates this CA signed." },
];

/** Gives a device the root certificate. The download needs no login, so a phone can fetch it. */
function TrustCard() {
  return (
    <Card title="Trust this authority on your devices">
      <p className="text-sm text-slate-300">
        Easiest from a phone: open <a className="underline" href="/trust" target="_blank" rel="noreferrer">/trust</a> on this controller's address. It needs no login and has a QR code.
      </p>
      <p className="text-sm text-slate-300">Once a device trusts the CA, every certificate it signs shows as secure there, and nothing needs to be reachable to check it afterwards.</p>
      <ul className="mt-3 divide-y divide-slate-700/60">
        {DEVICES.map((d) => (
          <li key={d.name} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
            <div className="min-w-0 max-w-xl">
              <p className="font-medium text-slate-100">{d.name}</p>
              <p className="text-slate-400">{d.steps}</p>
            </div>
            <a className="inline-flex shrink-0 items-center gap-2 underline" href={`${CA_URL}?format=${d.format}`} download>
              <Download className="h-4 w-4" /> {d.label}
            </a>
          </li>
        ))}
      </ul>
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
