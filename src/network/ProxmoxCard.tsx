import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, KeyRound, ShieldCheck } from "lucide-react";
import { Button, Card, Field, inputClass } from "@/components/ui";
import { useProxmox, useProxmoxMutations } from "./hooks";

/** SHA-256 as the pairs of hex digits Proxmox shows, so it can be compared by eye. */
export const spaced = (fp: string) => fp.toUpperCase().replace(/(..)(?!$)/g, "$1:");

/**
 * Where an admin connects Proxmox. Read only: it lists hosts, machines, containers and bridges for the map. The token
 * secret is sent once and never shown again. A certificate is trusted only after the person has compared its
 * fingerprint with the one Proxmox shows and chosen to trust it.
 */
export default function ProxmoxCard({ error }: { error?: string }) {
  const { data: status } = useProxmox(true);
  const m = useProxmoxMutations();
  const [url, setUrl] = useState("");
  const [tokenId, setTokenId] = useState("");
  const [secret, setSecret] = useState("");
  const [trust, setTrust] = useState<string | null>(null); // the fingerprint the person chose to trust, or "" to stop pinning
  const checkCert = m.certificate.mutate;

  useEffect(() => {
    if (status) {
      setUrl(status.url);
      setTokenId(status.token_id);
    }
  }, [status]);

  function submit(e: FormEvent) {
    e.preventDefault();
    m.save.mutate(
      { url, token_id: tokenId, ...(secret ? { secret } : {}), ...(trust !== null ? { fingerprint: trust } : {}) },
      {
        onSuccess: () => {
          setSecret("");
          setTrust(null);
          m.test.mutate(undefined, { onError: (err) => { if (/certificate/i.test(err.message)) checkCert(url); } });
        },
      },
    );
  }

  const cert = m.certificate.data;
  const tested = m.test.data;
  const problem = (m.save.error ?? m.test.error ?? m.forget.error) as Error | null;
  return (
    <Card title="Proxmox">
      <form onSubmit={submit} className="grid gap-3 text-sm md:grid-cols-2 md:items-end">
        <Field label="Proxmox address" hint="A host or cluster member, for example 192.168.4.20. Port 8006 is assumed.">
          <input className={inputClass} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="192.168.4.20" autoComplete="off" required />
        </Field>
        <Field label="Token ID" hint="Looks like pi-controller@pve!map">
          <input className={inputClass} value={tokenId} onChange={(e) => setTokenId(e.target.value)} placeholder="user@realm!tokenname" autoComplete="off" required />
        </Field>
        <Field label="Token secret" hint={status?.has_secret ? "A secret is saved. Leave blank to keep it." : "Shown once when you create the token in Proxmox."}>
          <input className={inputClass} type="password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={status?.has_secret ? "••••••••" : "Paste the token secret"} autoComplete="off" required={!status?.has_secret} />
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => checkCert(url)} disabled={!url || m.certificate.isPending}>Check certificate</Button>
          <Button type="submit" disabled={m.save.isPending || m.test.isPending}>{status?.configured ? "Save and test" : "Connect"}</Button>
          {status?.configured && <Button type="button" variant="outline" onClick={() => m.forget.mutate()} disabled={m.forget.isPending}>Forget</Button>}
        </div>

        {cert && (
          <div className="space-y-2 rounded-lg border border-slate-700/60 p-3 md:col-span-2" role="group" aria-label="Certificate">
            <p className="text-slate-300">The server presents this certificate{cert.self_signed ? " (it signed itself, as Proxmox does by default)" : ""}:</p>
            <p className="break-all font-mono text-xs text-slate-100">{spaced(cert.fingerprint)}</p>
            <p className="text-xs text-slate-400">{cert.subject}{cert.not_after ? ` · expires ${new Date(cert.not_after).toLocaleDateString()}` : ""}</p>
            {cert.trusted ? (
              <p className="flex items-center gap-2 text-emerald-300"><ShieldCheck className="h-4 w-4" /> It is signed by an authority this controller trusts, so there is nothing to confirm.</p>
            ) : trust === cert.fingerprint ? (
              <p className="flex items-center gap-2 text-emerald-300"><ShieldCheck className="h-4 w-4" /> This certificate will be trusted when you save. Any other one is refused.</p>
            ) : (
              <>
                <p className="text-amber-300">Compare these digits with the fingerprint Proxmox shows under Datacenter, your node, System, Certificates. Only trust it if they are the same.</p>
                <Button type="button" variant="outline" onClick={() => setTrust(cert.fingerprint)}>They match: trust this certificate</Button>
              </>
            )}
          </div>
        )}
        {m.certificate.error && <p role="alert" className="text-rose-300 md:col-span-2">{(m.certificate.error as Error).message}</p>}

        {status?.pinned && trust === null && (
          <div className="space-y-1 md:col-span-2">
            <p className="text-slate-400">Trusted certificate (SHA-256): <span className="break-all font-mono text-xs">{spaced(status.fingerprint ?? "")}</span></p>
            <button type="button" className="text-xs text-slate-400 underline" onClick={() => setTrust("")}>Stop pinning and check against trusted authorities instead</button>
          </div>
        )}
        {trust === "" && <p className="text-amber-300 md:col-span-2">The pinned certificate will be removed when you save.</p>}
        {status?.warning && <p role="note" className="text-amber-300 md:col-span-2">{status.warning}</p>}
      </form>

      <div role="status" className="mt-3 space-y-1 text-sm">
        {tested?.ok && <p className="flex items-center gap-2 text-emerald-300"><CheckCircle2 className="h-4 w-4" /> Connected: {tested.summary}.{tested.partial ? " Some machines' network cards are still being read." : ""}</p>}
        {tested?.message && <p className="text-amber-300">{tested.message}</p>}
        {problem && <p role="alert" className="text-rose-300">{problem.message}</p>}
        {error && !problem && <p role="alert" className="text-amber-300">{error}</p>}
        {status?.has_secret && !tested && !problem && !error && <p className="flex items-center gap-2 text-slate-400"><KeyRound className="h-4 w-4" /> Token saved and encrypted. Read only: nothing is changed on Proxmox.</p>}
      </div>

      <details className="mt-3 text-sm text-slate-300">
        <summary className="cursor-pointer text-cyan-300">How do I create a token with the fewest rights?</summary>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-slate-400">
          <li>In Proxmox, Datacenter, Permissions, Users: add a user such as <span className="font-mono">pi-controller@pve</span>. It needs no password.</li>
          <li>API Tokens: add a token, for example <span className="font-mono">map</span>, and leave Privilege Separation ticked. Copy the secret.</li>
          <li>Permissions, Add, API Token Permission: path <span className="font-mono">/</span>, that token, role <span className="font-mono">PVEAuditor</span>, Propagate on. That role can only read.</li>
          <li>Enter the address, token ID and secret above, then Check certificate.</li>
        </ol>
      </details>
    </Card>
  );
}
