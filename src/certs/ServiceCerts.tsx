import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { api } from "@/api/client";
import { useIssuedCerts } from "./hooks";
import { expiryOf, expiryWords } from "./summary";
import { ProgressBar, type Tone } from "@/components/display";
import { Button, Card, Empty, ErrorState, Loading, StatusBadge, fmtTime } from "@/components/ui";

export interface IssuedCert { id: string; label: string; names?: string[] | null; ips?: string[] | null; serial: string; not_after: string; days_left: number; issued_by?: string }
export interface IssuedList { certificates: IssuedCert[] | null; warn_days: number }
export interface IssueBody { label: string; names: string[]; ips: string[]; ttl_days: number; csr?: string }
export interface Issued { id: string; label: string; not_after: string; cert: string; full_chain: string; key?: string }

/** The products people ask for first. The steps come from each product's documentation and are not run against real installs. */
export interface Preset { id: string; name: string; steps: string }
export const PRESETS: Preset[] = [
  { id: "proxmox", name: "Proxmox VE", steps: "Node, System, Certificates, Upload Custom Certificate: paste the key and the full chain. Or put them in /etc/pve/local/pveproxy-ssl.key and pveproxy-ssl.pem and run systemctl restart pveproxy." },
  { id: "truenas", name: "TrueNAS", steps: "System, Certificates, Add, Import Certificate: paste the full chain and the key. Then System, General, GUI, and pick it as the web interface certificate." },
  { id: "grafana", name: "Grafana", steps: "In grafana.ini under [server] set protocol = https, cert_file to the full chain and cert_key to the key, then restart Grafana." },
  { id: "prometheus", name: "Prometheus", steps: "In a web config file set tls_server_config cert_file and key_file, and start Prometheus with --web.config.file. Scrapers use the CA download as tls_config.ca_file." },
  { id: "other", name: "Something else", steps: "Give the service the full chain as its certificate and the key as its private key, then restart it." },
];

/** "a, b  c" into ["a","b","c"]. */
export function splitList(s: string): string[] {
  return s.split(/[\s,]+/).filter(Boolean);
}

export const MAX_DAYS = 825;
export const DEFAULT_DAYS = 365;

/** What to send, or the reason it cannot be sent yet. Names and addresses are the CA's to judge; this only keeps out the obvious. */
export function issueRequest(label: string, names: string, ips: string, days: number, csr: string): IssueBody | string {
  const n = splitList(names);
  const i = splitList(ips);
  if (!label.trim()) return "Say what the certificate is for.";
  if (n.length + i.length === 0) return "Give at least one name or address.";
  if (!Number.isInteger(days) || days < 1 || days > MAX_DAYS) return `Days must be between 1 and ${MAX_DAYS}.`;
  return { label: label.trim(), names: n, ips: i, ttl_days: days, csr: csr.trim() || undefined };
}

/** A year of validity fills the bar; the colour follows the warning window. */
export const BAR_DAYS = 365;
export const EXPIRY_TONE: Record<"expired" | "soon" | "ok" | "unknown", Tone> = { expired: "bad", soon: "warn", ok: "ok", unknown: "muted" };

/** How a certificate's expiry reads on the list. */
export function expiryTone(daysLeft: number, warnDays: number): "expired" | "soon" | "ok" {
  if (daysLeft < 0) return "expired";
  return daysLeft <= warnDays ? "soon" : "ok";
}

function save(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/x-pem-file" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** Issues a certificate for a service outside the fleet, and lists every certificate with its expiry. */
export function ServiceCerts() {
  const qc = useQueryClient();
  const list = useIssuedCerts();
  const [preset, setPreset] = useState(PRESETS[0]);
  const [label, setLabel] = useState(PRESETS[0].name);
  const [names, setNames] = useState("");
  const [ips, setIps] = useState("");
  const [days, setDays] = useState(DEFAULT_DAYS);
  const [csr, setCsr] = useState("");
  const [problem, setProblem] = useState("");
  const [result, setResult] = useState<Issued | null>(null);
  const issue = useMutation({
    mutationFn: (b: IssueBody) => api.post<Issued>("/ca/issue", b),
    onSuccess: (r) => { setResult(r); qc.invalidateQueries({ queryKey: ["ca"] }); },
  });
  const pick = (id: string) => {
    const p = PRESETS.find((x) => x.id === id) ?? PRESETS[0];
    setPreset(p);
    setLabel(p.id === "other" ? "" : p.name);
  };
  const submit = () => {
    const b = issueRequest(label, names, ips, days, csr);
    if (typeof b === "string") { setProblem(b); return; }
    setProblem("");
    setResult(null);
    issue.mutate(b);
  };
  const reissue = (c: IssuedCert) => {
    setLabel(c.label);
    setNames((c.names ?? []).join(", "));
    setIps((c.ips ?? []).join(", "));
    setResult(null);
  };
  const field = "mt-1 w-full rounded-md border border-slate-600 bg-slate-950/60 px-2 py-1 text-sm text-slate-100";
  return (
    <>
      <Card title="Issue a certificate for a service">
        <p className="text-sm text-slate-300">
          For Proxmox, TrueNAS, Grafana, Prometheus and other services outside your cluster. Asking here, as an admin, is the approval.
          The key is shown once and is never stored.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="text-sm text-slate-300">Service
            <select className={field} value={preset.id} onChange={(e) => pick(e.target.value)}>
              {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className="text-sm text-slate-300">Label
            <input className={field} value={label} onChange={(e) => setLabel(e.target.value)} />
          </label>
          <label className="text-sm text-slate-300">Names (for example pve.home.arpa)
            <input className={field} value={names} onChange={(e) => setNames(e.target.value)} placeholder="pve.home.arpa" />
          </label>
          <label className="text-sm text-slate-300">IP addresses (optional)
            <input className={field} value={ips} onChange={(e) => setIps(e.target.value)} placeholder="192.168.1.20" />
          </label>
          <label className="text-sm text-slate-300">Valid for (days, up to {MAX_DAYS})
            <input className={field} type="number" min={1} max={MAX_DAYS} value={days} onChange={(e) => setDays(Number(e.target.value))} />
          </label>
        </div>
        <label className="mt-3 block text-sm text-slate-300">Or paste a certificate request, to keep the key on the service
          <textarea className={`${field} font-mono`} rows={3} value={csr} onChange={(e) => setCsr(e.target.value)} placeholder="-----BEGIN CERTIFICATE REQUEST-----" />
        </label>
        <p className="mt-2 text-xs text-slate-400">Install: {preset.steps}</p>
        <Button className="mt-3" onClick={submit} disabled={issue.isPending}>Issue certificate</Button>
        {problem && <p role="alert" className="mt-2 text-sm text-rose-300">{problem}</p>}
        {issue.error && <p role="alert" className="mt-2 text-sm text-rose-300">{(issue.error as Error).message.replace(/^invalid input:\s*/i, "")}</p>}
        {result && <Result r={result} />}
      </Card>
      <Card title="Certificates and when they expire">
        {list.isLoading ? <Loading /> : list.error || !list.data ? <ErrorState error={list.error} /> : (
          (list.data.certificates ?? []).length === 0 ? <Empty>No certificates yet.</Empty> : (
            <ul className="divide-y divide-slate-700/60">
              {(list.data.certificates ?? []).map((c) => {
                const e = expiryOf(c, list.data.warn_days);
                const tone = e.state;
                return (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-100">{c.label} <StatusBadge status={tone === "ok" ? "active" : tone === "soon" ? "degraded" : tone === "expired" ? "failed" : "pending"} label={expiryWords(e)} /></p>
                      <p className="break-all text-slate-400">{[...(c.names ?? []), ...(c.ips ?? [])].join(", ")}</p>
                      <p className="text-xs text-slate-500">{Number.isFinite(Date.parse(c.not_after)) ? `Expires ${fmtTime(c.not_after)}` : "Expiry date not readable"}</p>
                      <ProgressBar className="mt-1.5 max-w-xs" value={e.state === "unknown" ? 0 : e.days} total={BAR_DAYS} tone={EXPIRY_TONE[tone]}
                        label={`Days left for ${c.label}, out of a year`} />
                    </div>
                    <Button variant="outline" onClick={() => reissue(c)}>Reissue</Button>
                  </li>
                );
              })}
            </ul>
          )
        )}
      </Card>
    </>
  );
}

function Result({ r }: { r: Issued }) {
  return (
    <div className="mt-4 rounded-lg border border-emerald-500/40 p-3 text-sm">
      <p className="text-emerald-300">Issued for {r.label}, valid until {fmtTime(r.not_after)}.</p>
      {r.key ? <p className="mt-1 text-amber-300">The key is only here, now. Download it before you leave this page; it is not kept anywhere.</p>
        : <p className="mt-1 text-slate-400">The key stayed with your service.</p>}
      <div className="mt-2 flex flex-wrap gap-3">
        <Button variant="outline" onClick={() => save(`${r.label}-fullchain.pem`, r.full_chain)}><Download className="mr-1 inline h-4 w-4" />Full chain</Button>
        <Button variant="outline" onClick={() => save(`${r.label}.crt`, r.cert)}><Download className="mr-1 inline h-4 w-4" />Certificate only</Button>
        {r.key && <Button variant="outline" onClick={() => save(`${r.label}.key`, r.key ?? "")}><Download className="mr-1 inline h-4 w-4" />Private key</Button>}
      </div>
    </div>
  );
}
