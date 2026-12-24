import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useCreateJoinToken } from "@/api/hooks";
import { Button, Card, CodeBlock, ErrorState, Field, fmtTime, inputClass } from "@/components/ui";

const TTLS = [["15m", "15 minutes"], ["1h", "1 hour"], ["6h", "6 hours"], ["24h", "24 hours"]];

/** Admin-only: issue a single-use join token that a new node uses to enroll itself. */
export default function AddNode() {
  const create = useCreateJoinToken();
  const [description, setDescription] = useState("");
  const [ttl, setTtl] = useState("1h");
  const [insecure, setInsecure] = useState(false);
  const [nodeName, setNodeName] = useState("");
  const [replace, setReplace] = useState(false);
  const [copied, setCopied] = useState<"ok" | "failed" | null>(null);
  const result = create.data;

  function submit(e: FormEvent) {
    e.preventDefault();
    setCopied(null);
    create.mutate({ description, ttl, ...(insecure ? { insecure: true } : {}), ...(nodeName.trim() ? { node_name: nodeName.trim() } : {}), ...(replace ? { allow_replace: true } : {}) });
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
          <Field label="Node name (optional)" hint="Names the node when joining from an SD card. Default is the node's hostname.">
            <input className={inputClass} value={nodeName} onChange={(e) => setNodeName(e.target.value)} maxLength={63} />
          </Field>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={insecure} onChange={(e) => setInsecure(e.target.checked)} />
            <span>
              Allow an insecure (plain HTTP) install command
              <span className="block text-xs text-slate-500">Needed when the controller isn't serving TLS. Only use this on a trusted network.</span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
            <span>
              Replace an existing node
              <span className="block text-xs text-slate-500">Tick this when you re-flashed a node that is already listed. Without it, a machine that is already a node is refused. A node that is a server in a cluster can't be replaced; remove it from the cluster first.</span>
            </span>
          </label>
          <Button type="submit" disabled={create.isPending}>{create.isPending ? "Creating…" : "Create token"}</Button>
        </form>
      </Card>

      <Card title="Or skip the token">
        <p className="text-sm">
          On a node that already has <code>pi</code>, run <code>pi join --request</code>. It finds this controller on your network, shows a code, and waits.
          The request appears on the <strong>Nodes</strong> page, where you approve it if the code matches. Use <code>--pin</code> or <code>--ca-file</code> so the node can check this controller.
        </p>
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
              Your nodes on another network than this one? <Link className="underline" to="/discovery">Find nodes across networks</Link>. Once the node joins it appears under <Link className="underline" to="/nodes">Nodes</Link>.
            </p>
          </div>
        </Card>
      )}

      {result?.boot_files && Object.keys(result.boot_files).length > 0 && (
        <Card title="Or: join from an SD card, with no shell">
          <SdCard files={result.boot_files} onCopy={copy} />
        </Card>
      )}
    </div>
  );
}

const USER_DATA_SNIPPET = "runcmd:\n  - [sh, /boot/firmware/pi-join.sh]";

/** Steps and downloads for joining a node on first boot from files on its boot partition. */
function SdCard({ files, onCopy }: { files: Record<string, string>; onCopy: (v: string) => void }) {
  return (
    <div className="space-y-3 text-sm">
      <p role="note" className="rounded-md bg-amber-50 p-3 text-amber-900 dark:bg-amber-950 dark:text-amber-200">
        Needs Raspberry Pi OS <strong>Trixie (Nov 2025) or newer</strong>. The card must be used before this token expires
        (24 hours at most), and <code>pi-join.conf</code> holds the token until first boot, so treat the card like a password.
      </p>
      <ol className="list-decimal space-y-2 pl-5">
        <li>Flash the card with Raspberry Pi Imager (set Wi-Fi, SSH and so on) and leave it mounted. The boot partition is called <code>bootfs</code>.</li>
        <li>
          Download these files and copy them into <code>bootfs</code>:
          <div className="mt-2 flex flex-wrap gap-2">
            {Object.entries(files).map(([name, content]) => (
              <Button key={name} variant="outline" type="button" onClick={() => download(name, content)}>Download {name}</Button>
            ))}
          </div>
        </li>
        <li>
          Add this to <code>user-data</code> in <code>bootfs</code> (merge it into an existing <code>runcmd</code> if there is one):
          <div className="mt-2"><Snippet label="user-data" value={USER_DATA_SNIPPET} onCopy={onCopy} /></div>
        </li>
        <li>Eject the card and boot the node. It installs <code>pi</code>, joins, and deletes <code>pi-join.conf</code>. Progress is in <code>/var/log/pi-join.log</code>.</li>
      </ol>
      <p className="text-xs text-slate-500">
        <code>pi boot-config --boot /Volumes/bootfs --controller &lt;url&gt; --token &lt;token&gt;</code> does steps 2 and 3 for you
        if you have the <code>pi</code> binary on your computer.
      </p>
    </div>
  );
}

/** Saves text as a file through a temporary link; no server round trip, so the token stays in the browser. */
function download(name: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/plain" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function Snippet({ label, value, onCopy }: { label: string; value: string; onCopy: (v: string) => void }) {
  return (
    <div>
      <div className="mb-1 text-xs uppercase tracking-wide text-slate-500">{label}</div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <div className="min-w-0 flex-1"><CodeBlock label={label} text={value} copy={false} /></div>
        <Button variant="outline" type="button" onClick={() => onCopy(value)}>Copy</Button>
      </div>
    </div>
  );
}
