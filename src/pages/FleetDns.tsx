import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, Copy } from "lucide-react";
import UnifiCard from "@/network/UnifiCard";
import { useUnifi } from "@/network/hooks";
import { useDnsSd, useDnsSdMutations } from "@/discovery/hooks";
import { DEFAULT_DOMAIN, ROUTERS, checkCommand, routerGuide } from "@/discovery/routers";
import { Button, Card, ErrorState, Field, Loading, inputClass } from "@/components/ui";
import type { DnsSdStatus } from "@/api/types";

/**
 * Lets nodes be found from other networks without an mDNS reflector: the nodes
 * answer DNS for one domain, and the router forwards only that domain to them.
 * The router stays everyone's resolver, so the house never depends on the lab.
 */
export default function FleetDns() {
  const status = useDnsSd();
  if (status.isLoading) return <Loading />;
  if (status.error || !status.data) return <ErrorState error={status.error} />;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="aurora-text text-3xl font-bold">Find nodes on other networks</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-400">
          mDNS only reaches the network it is on. Instead, your nodes can answer ordinary DNS for one small domain, and your router passes
          just that domain to them. Everything else keeps using your normal DNS, so if the nodes are off, nothing else is affected.
        </p>
      </div>
      <DomainStep data={status.data} />
      {status.data.domain && <RouterStep data={status.data} />}
      {status.data.domain && <CheckStep domain={status.data.domain} />}
    </div>
  );
}

function DomainStep({ data }: { data: DnsSdStatus }) {
  const { save } = useDnsSdMutations();
  const [domain, setDomain] = useState(data.domain || DEFAULT_DOMAIN);
  useEffect(() => { if (data.domain) setDomain(data.domain); }, [data.domain]);
  const rt = data.runtime;

  function submit(e: FormEvent) {
    e.preventDefault();
    save.mutate({ domain, serve: true });
  }
  return (
    <Card title="1. Pick a domain">
      <form onSubmit={submit} className="flex flex-wrap items-end gap-3 text-sm">
        <Field label="Fleet domain" hint="Only for your nodes. home.arpa is reserved for home networks. Avoid .local, which is mDNS.">
          <input className={inputClass} value={domain} onChange={(e) => setDomain(e.target.value)} spellCheck={false} required />
        </Field>
        <Button type="submit" disabled={save.isPending}>{data.serve ? "Save" : "Turn on"}</Button>
      </form>
      <div role="status" className="mt-3 space-y-1 text-sm">
        {save.error && <p role="alert" className="text-rose-300">{(save.error as Error).message}</p>}
        {data.serve && rt.running && <p className="flex items-center gap-2 text-emerald-300"><CheckCircle2 className="h-4 w-4" /> This node answers DNS for {data.domain} on {(rt.listening ?? []).join(", ")}.</p>}
        {data.serve && !rt.running && !rt.error && <p className="text-slate-400">Starting. This takes a few seconds.</p>}
        {rt.error && <p role="alert" className="text-amber-300">This node could not start answering DNS: {rt.error}. Port 53 needs the node to run as root, and nothing else may be using it.</p>}
      </div>
    </Card>
  );
}

function RouterStep({ data }: { data: DnsSdStatus }) {
  const { data: unifi } = useUnifi(true);
  const m = useDnsSdMutations();
  const [kind, setKind] = useState(unifi?.configured ? "" : "other");
  const u = data.unifi;
  const problem = (m.applyUnifi.error ?? m.removeUnifi.error ?? m.allowUnifiChanges.error) as Error | null;
  const done = u.configured && u.forwards.length > 0 && u.missing.length === 0;

  return (
    <Card title="2. Tell your router">
      <p className="text-sm text-slate-300">
        Forward only <code className="font-mono">{data.domain}</code> to {data.forwarders.length ? data.forwarders.join(", ") : "your nodes"}.
        {data.forwarders.length === 1 && " Turn this on for a second node too, so one node being off changes nothing."}
      </p>
      {u.configured ? (
        <div className="mt-3 space-y-3 text-sm">
          {done && <p className="flex items-center gap-2 text-emerald-300"><CheckCircle2 className="h-4 w-4" /> UniFi forwards {data.domain} to {u.forwards.map((f) => f.ip_address).join(", ")}.</p>}
          {!u.allow_changes && (
            <div>
              <p className="text-slate-300">UniFi is connected read-only. To set this up for you, Pi Controller needs your OK to change UniFi. It will only add DNS forwarding for {data.domain}.</p>
              <Button className="mt-2" onClick={() => unifi && m.allowUnifiChanges.mutate(unifi)} disabled={!unifi || m.allowUnifiChanges.isPending}>Allow Pi Controller to change UniFi</Button>
            </div>
          )}
          {u.allow_changes && !done && (
            <Button onClick={() => m.applyUnifi.mutate()} disabled={m.applyUnifi.isPending}>Set up UniFi for me</Button>
          )}
          {u.allow_changes && u.forwards.length > 0 && (
            <Button variant="outline" onClick={() => m.removeUnifi.mutate()} disabled={m.removeUnifi.isPending}>Remove the forwarding</Button>
          )}
          {u.error && <p role="alert" className="text-amber-300">{u.error}</p>}
          {problem && <p role="alert" className="text-rose-300">{problem.message}</p>}
          <p className="text-xs text-slate-500">Not on UniFi, or you would rather do it yourself? Pick your router below.</p>
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          <p className="text-sm text-slate-300">On UniFi, connect it here and Pi Controller sets this up with no typing on the router.</p>
          <UnifiCard />
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Router type">
        {ROUTERS.map((r) => (
          <button key={r.id} type="button" aria-pressed={kind === r.id} onClick={() => setKind(kind === r.id ? "" : r.id)}
            className={`rounded-full border px-3 py-1 text-xs ${kind === r.id ? "border-cyan-400 text-cyan-200" : "border-slate-600 text-slate-300 hover:border-cyan-400/60"}`}>
            {r.label}
          </button>
        ))}
      </div>
      {kind && <Guide kind={kind} domain={data.domain} forwarders={data.forwarders} />}
    </Card>
  );
}

function Guide({ kind, domain, forwarders }: { kind: string; domain: string; forwarders: string[] }) {
  const g = routerGuide(kind, domain, forwarders);
  return (
    <div className="mt-3 space-y-2 text-sm">
      <ol className="list-decimal space-y-1 pl-5 text-slate-300">{g.steps.map((s) => <li key={s}>{s}</li>)}</ol>
      {g.snippet && <CopyBlock text={g.snippet} />}
    </div>
  );
}

function CopyBlock({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false); // no clipboard access; the text is selectable
    }
  }
  return (
    <div className="relative">
      <pre className="overflow-x-auto rounded-lg border border-slate-700 bg-slate-950/80 p-3 pr-20 font-mono text-xs text-cyan-100">{text}</pre>
      <button type="button" onClick={copy} className="absolute right-2 top-2 inline-flex items-center gap-1 rounded border border-slate-600 px-2 py-1 text-xs text-slate-300 hover:border-cyan-400/60">
        <Copy className="h-3 w-3" /> {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

function CheckStep({ domain }: { domain: string }) {
  return (
    <Card title="3. Check it">
      <p className="text-sm text-slate-300">From a machine on the other network, this should list your nodes:</p>
      <div className="mt-2"><CopyBlock text={checkCommand(domain)} /></div>
      <p className="mt-3 text-sm text-slate-400">
        The Pi Controller desktop app and <code className="font-mono">pi discover</code> then find nodes through DNS as well as mDNS. In the app, type {domain} in the box under Find nodes, or leave it blank to use the network's own search domain.
      </p>
    </Card>
  );
}
