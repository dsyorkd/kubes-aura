import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, KeyRound } from "lucide-react";
import { Button, Card, Field, inputClass } from "@/components/ui";
import { useUnifi, useUnifiMutations } from "./hooks";

/**
 * Where an admin connects a UniFi console. The key is sent once and never shown
 * again: the server only says whether one is saved.
 */
export default function UnifiCard({ error }: { error?: string }) {
  const { data: status } = useUnifi(true);
  const m = useUnifiMutations();
  const [url, setUrl] = useState("");
  const [key, setKey] = useState("");
  const [insecure, setInsecure] = useState(false); // a self-signed console is a choice the person makes, not the default
  const [forgetPin, setForgetPin] = useState(false);

  useEffect(() => {
    if (status) {
      setUrl(status.url);
      if (status.configured) setInsecure(status.insecure_tls);
    }
  }, [status]);

  function submit(e: FormEvent) {
    e.preventDefault();
    m.save.mutate({ url, insecure_tls: insecure, ...(forgetPin ? { forget_pin: true } : {}), ...(key ? { api_key: key } : {}) }, { onSuccess: () => { setKey(""); setForgetPin(false); m.test.mutate(); } });
  }

  const tested = m.test.data;
  const problem = (m.save.error ?? m.test.error ?? m.forget.error) as Error | null;
  return (
    <Card title="UniFi">
      <form onSubmit={submit} className="grid gap-3 text-sm md:grid-cols-[1fr_1fr_auto] md:items-end">
        <Field label="Console address" hint="The UniFi gateway, for example 192.168.1.1">
          <input className={inputClass} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="192.168.1.1" autoComplete="off" required />
        </Field>
        <Field label="API key" hint={status?.has_key ? "A key is saved. Leave blank to keep it." : "Create one in UniFi under Settings, Control Plane, Integrations."}>
          <input className={inputClass} type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder={status?.has_key ? "••••••••" : "Paste your API key"} autoComplete="off" required={!status?.has_key} />
        </Field>
        <div className="flex gap-2">
          <Button type="submit" disabled={m.save.isPending || m.test.isPending}>{status?.configured ? "Save and test" : "Connect"}</Button>
          {status?.configured && <Button type="button" variant="outline" onClick={() => m.forget.mutate()} disabled={m.forget.isPending}>Forget</Button>}
        </div>
        <label className="flex items-center gap-2 text-slate-300 md:col-span-3">
          <input type="checkbox" checked={insecure} onChange={(e) => setInsecure(e.target.checked)} />
          Trust the console's own self-signed certificate (most UniFi gateways use one). The first connection remembers it and later ones must match.
        </label>
        {insecure && status?.pinned && (
          <div className="space-y-1 md:col-span-3">
            <p className="text-slate-400">Remembered certificate (SHA-256): <span className="break-all font-mono text-xs">{status.fingerprint}</span></p>
            <label className="flex items-center gap-2 text-slate-300">
              <input type="checkbox" checked={forgetPin} onChange={(e) => setForgetPin(e.target.checked)} />
              The console's certificate was replaced on purpose: remember the new one
            </label>
          </div>
        )}
        {status?.warning && <p role="note" className="text-amber-300 md:col-span-3">{status.warning}</p>}
      </form>
      <div role="status" className="mt-3 space-y-1 text-sm">
        {tested?.ok && <p className="flex items-center gap-2 text-emerald-300"><CheckCircle2 className="h-4 w-4" /> Connected to site {tested.site}: {tested.devices} devices, {tested.networks} networks.</p>}
        {problem && <p role="alert" className="text-rose-300">{problem.message}</p>}
        {error && !problem && <p role="alert" className="text-amber-300">{error}</p>}
        {status?.has_key && !tested && !problem && !error && <p className="flex items-center gap-2 text-slate-400"><KeyRound className="h-4 w-4" /> Key saved and encrypted. {status.allow_changes ? "Pi Controller may change DNS forwarding for your fleet domain." : "Read only: nothing is changed on your UniFi."}</p>}
      </div>
    </Card>
  );
}
