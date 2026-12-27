import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { ApiError, api } from "@/api/client";
import { Button, Card, ErrorState } from "@/components/ui";
import type { IssuedList } from "./ServiceCerts";

export interface Replacement {
  mode: "planned" | "stolen";
  phase: "prepared" | "switched" | "retiring";
  started_at: string;
  old_fingerprint: string;
  new_fingerprint: string;
  tokens_removed?: number;
}

const REPLACEMENT = "/ca/replacement";
const CERT = "/api/v1/ca/certificate";
const KEY = ["ca", "replacement"];

/** The replacement under way, or null when there is none (the controller answers 404 then). */
export function useReplacement() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => {
      try {
        return await api.get<Replacement>(REPLACEMENT);
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) return null;
        throw e;
      }
    },
  });
}

function useStep() {
  const qc = useQueryClient();
  const done = () => { qc.invalidateQueries({ queryKey: KEY }); qc.invalidateQueries({ queryKey: ["ca"] }); };
  return {
    start: useMutation({ mutationFn: (stolen: boolean) => api.post<Replacement>(REPLACEMENT, { stolen }), onSuccess: done }),
    step: useMutation({ mutationFn: (path: string) => api.post<Replacement>(`${REPLACEMENT}/${path}`, {}), onSuccess: done }),
    retire: useMutation({ mutationFn: (fp: string) => api.post<Replacement>(`${REPLACEMENT}/retire`, { old_fingerprint: fp }), onSuccess: done }),
    abort: useMutation({ mutationFn: () => api.del<void>(REPLACEMENT), onSuccess: done }),
  };
}

const fp = (s: string) => <p className="mt-1 break-all font-mono text-xs text-slate-200">{s}</p>;

function Problem({ error }: { error: unknown }) {
  return error ? <p role="alert" className="mt-2 text-sm text-rose-300">{(error as Error).message}</p> : null;
}

/**
 * Replacing the root authority: start a new one beside the old, switch signing to it once devices trust it, then retire
 * the old one. After a stolen key the same steps run faster and the old key never signs again.
 */
export function ReplaceAuthority() {
  const q = useReplacement();
  if (q.isLoading) return null;
  if (q.error) return <ErrorState error={q.error} />;
  return q.data ? <Under replacement={q.data} /> : <Begin />;
}

function Begin() {
  const { start } = useStep();
  const [sure, setSure] = useState(false);
  return (
    <Card title="Replace the authority">
      <p className="text-sm text-slate-300">
        Replace the root certificate with a new one, in steps, so nothing is left without a root it trusts. Use it when the key may have been
        stolen, or to move to a new one on purpose.
      </p>
      <div className="mt-3 flex flex-wrap gap-3">
        <Button onClick={() => start.mutate(false)} disabled={start.isPending}>Start a planned replacement</Button>
        <Button variant="danger" onClick={() => (sure ? start.mutate(true) : setSure(true))} disabled={start.isPending}>
          {sure ? "Yes, the key may be stolen: start now" : "The key was stolen"}
        </Button>
      </div>
      {sure && (
        <p className="mt-2 text-xs text-amber-200">
          This also cancels the join tokens nobody has used yet, because a thief may have read them, and the old key will never sign again. Nothing
          is signed with the new root until you switch.
        </p>
      )}
      <Problem error={start.error} />
    </Card>
  );
}

function Under({ replacement: r }: { replacement: Replacement }) {
  const { step, retire, abort } = useStep();
  const stolen = r.mode === "stolen";
  const switched = r.phase !== "prepared";
  const [typed, setTyped] = useState("");
  const err = step.error ?? retire.error ?? abort.error;
  return (
    <Card title={stolen ? "Replacing the authority after a theft" : "Replacing the authority"}>
      <ol className="space-y-4 text-sm text-slate-300">
        <li>
          <p className="font-medium text-slate-100">1. New authority made{r.tokens_removed ? `; ${r.tokens_removed} unused join tokens cancelled` : ""}</p>
          <p className="text-xs text-slate-400">New fingerprint (SHA-256). Compare it on each device before you trust it.</p>
          {fp(r.new_fingerprint)}
          <p className="mt-2 text-xs text-slate-400">Put it on every device and service. Phones can open /trust, which now offers it too.</p>
          <p className="mt-1 flex flex-wrap gap-3">
            {[["mobileconfig", "iPhone, iPad, Mac"], ["der", "Windows, Android"], ["pem", "Linux"], ["chain", "Services"]].map(([f, label]) => (
              <a key={f} className="inline-flex items-center gap-1 underline" href={`${CERT}?which=next&format=${f}`} download>
                <Download className="h-4 w-4" /> {label}
              </a>
            ))}
          </p>
        </li>
        <li>
          <p className="font-medium text-slate-100">2. Switch signing to the new authority</p>
          {switched ? <p className="text-xs text-emerald-300">Done. Everything new is signed by the new authority.</p> : (
            <>
              <p className="text-xs text-slate-400">Do this once your devices trust the new one. Devices that only trust the old one will refuse new certificates.</p>
              <Button className="mt-2" onClick={() => step.mutate("switch")} disabled={step.isPending}>Switch to the new authority</Button>
            </>
          )}
        </li>
        {switched && (
          <li>
            <Worksheet fingerprint={r.new_fingerprint} />
          </li>
        )}
        {switched && (
          <li>
            <p className="font-medium text-slate-100">4. Remove the old authority</p>
            <p className="text-xs text-slate-400">
              This replaces the old key and cannot be undone. It is refused while a cluster still holds a certificate issuer from the old authority.
              Type the old fingerprint to confirm:
            </p>
            {fp(r.old_fingerprint)}
            <input aria-label="Old fingerprint" className="mt-2 w-full max-w-xl rounded border border-slate-600 bg-slate-950 px-2 py-1 font-mono text-xs"
              value={typed} onChange={(e) => setTyped(e.target.value)} />
            <div className="mt-2">
              <Button variant="danger" onClick={() => retire.mutate(typed)} disabled={retire.isPending || !typed.trim()}>Remove the old authority</Button>
            </div>
          </li>
        )}
      </ol>
      <div className="mt-4 flex flex-wrap gap-3 border-t border-slate-700/60 pt-3">
        {!switched && <Button variant="outline" onClick={() => abort.mutate()} disabled={abort.isPending}>Cancel the replacement</Button>}
        {switched && !stolen && <Button variant="outline" onClick={() => step.mutate("switch-back")} disabled={step.isPending}>Go back to the old authority</Button>}
      </div>
      <Problem error={err} />
    </Card>
  );
}

const ticksKey = (fingerprint: string) => `ca-worksheet-${fingerprint}`;

function loadTicks(fingerprint: string): Record<string, boolean> {
  if (typeof window === "undefined") return {};
  try { return JSON.parse(window.localStorage.getItem(ticksKey(fingerprint)) ?? "{}"); } catch { return {}; }
}

/** One tick box per service certificate: issue it again under the new authority, install it, then tick. The page checks nothing. */
export function Worksheet({ fingerprint }: { fingerprint: string }) {
  const issued = useQuery({ queryKey: ["ca", "issued"], queryFn: () => api.get<IssuedList>("/ca/issued") });
  const [ticks, setTicks] = useState<Record<string, boolean>>(() => loadTicks(fingerprint));
  const rows = issued.data?.certificates ?? [];
  const toggle = (id: string) => {
    const next = { ...ticks, [id]: !ticks[id] };
    setTicks(next);
    if (typeof window !== "undefined") window.localStorage.setItem(ticksKey(fingerprint), JSON.stringify(next));
  };
  return (
    <>
      <p className="font-medium text-slate-100">3. Move each service to a new certificate</p>
      <p className="text-xs text-slate-400">
        Issue each certificate again below, install it on the service, then tick it. Ticks are your own notes; this page does not check the services.
      </p>
      {rows.length === 0 ? <p className="mt-2 text-xs text-slate-500">No service certificates were issued from here.</p> : (
        <ul className="mt-2 space-y-1">
          {rows.map((c) => (
            <li key={c.id}>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={!!ticks[c.id]} onChange={() => toggle(c.id)} />
                <span>{c.label}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
