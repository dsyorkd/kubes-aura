import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useCreateJoinToken } from "@/api/hooks";
import { Button, Card, ErrorState, Field, fmtTime, inputClass } from "@/components/ui";

const TTLS = [["15m", "15 minutes"], ["1h", "1 hour"], ["6h", "6 hours"], ["24h", "24 hours"]];

/** Admin-only: issue a single-use join token that a new node uses to enroll itself. */
export default function AddNode() {
  const create = useCreateJoinToken();
  const [description, setDescription] = useState("");
  const [ttl, setTtl] = useState("1h");
  const [insecure, setInsecure] = useState(false);
  const [copied, setCopied] = useState<"ok" | "failed" | null>(null);
  const result = create.data;

  function submit(e: FormEvent) {
    e.preventDefault();
    setCopied(null);
    create.mutate({ description, ttl, ...(insecure ? { insecure: true } : {}) });
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied("ok");
    } catch {
      setCopied("failed"); // no clipboard access (insecure context or denied permission)
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold">Add a node</h1>
      <Card title="1. Create a join token">
        <form onSubmit={submit} className="space-y-4">
          {create.error && <ErrorState error={create.error} />}
          <Field label="Description" hint="Shown in the token list, e.g. the node you plan to add.">
            <input className={inputClass} value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          <Field label="Valid for">
            <select className={inputClass} value={ttl} onChange={(e) => setTtl(e.target.value)}>
              {TTLS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Field>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={insecure} onChange={(e) => setInsecure(e.target.checked)} />
            <span>
              Allow an insecure (plain HTTP) install command
              <span className="block text-xs text-slate-500">Needed when the controller isn't serving TLS. Only use this on a trusted network.</span>
            </span>
          </label>
          <Button type="submit" disabled={create.isPending}>{create.isPending ? "Creating…" : "Create token"}</Button>
        </form>
      </Card>

      {result && (
        <Card title="2. Run this on the new node">
          <div className="space-y-3 text-sm">
            <p>This token works once and expires {fmtTime(result.expires_at)}. It is shown only now.</p>
            {result.install_warning && (
              <p role="alert" className="rounded-md bg-amber-50 p-3 text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                {result.install_warning}
              </p>
            )}
            {result.install_command ? (
              <Snippet label="Install command" value={result.install_command} onCopy={copy} />
            ) : (
              <>
                {!result.install_warning && (
                  <p className="rounded-md bg-amber-50 p-3 text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                    This controller doesn't return an install command yet, so only the token is available.
                  </p>
                )}
                <Snippet label="Join token" value={result.token} onCopy={copy} />
              </>
            )}
            {copied === "ok" && <p className="text-green-700 dark:text-green-400">Copied to clipboard.</p>}
            {copied === "failed" && <p className="text-red-700 dark:text-red-400">Couldn't copy automatically; select the text above and copy it manually.</p>}
            <p>
              Once the node joins it appears under <Link className="underline" to="/nodes">Nodes</Link>.
            </p>
          </div>
        </Card>
      )}
    </div>
  );
}

function Snippet({ label, value, onCopy }: { label: string; value: string; onCopy: (v: string) => void }) {
  return (
    <div>
      <div className="mb-1 text-xs uppercase tracking-wide text-slate-500">{label}</div>
      <div className="flex items-start gap-2">
        <code className="block flex-1 overflow-x-auto whitespace-pre rounded-md bg-slate-100 p-3 font-mono text-xs dark:bg-slate-800">{value}</code>
        <Button variant="outline" type="button" onClick={() => onCopy(value)}>Copy</Button>
      </div>
    </div>
  );
}
