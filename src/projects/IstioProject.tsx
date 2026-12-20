import { useState } from "react";
import { Link } from "react-router-dom";
import clsx from "clsx";
import { Check, Copy } from "lucide-react";
import { useClusters } from "@/api/hooks";
import { Button, Card, ErrorState, Field, LinkButton, Loading, inputClass } from "@/components/ui";
import MeshDiagram from "./MeshDiagram";
import {
  APP_MANIFEST, CLEANUP_COMMAND, DEFAULT_CONFIG, DOWNLOAD_COMMAND, EXPOSE_GATEWAY_COMMAND, PRESETS, ROUTING_MANIFEST,
  checks, egressManifest, ingressManifest, installCommand, parseHosts, problems, summary,
  type EgressMode, type IngressMode, type IstioConfig,
} from "./istio";

const STEPS = ["Design", "Install", "App", "Ingress", "Egress", "Verify"] as const;

function CopyBlock({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className="relative">
      <pre aria-label={label} tabIndex={0} className="overflow-x-auto rounded-md bg-slate-900 p-3 pr-20 text-xs leading-relaxed text-slate-100">{text}</pre>
      <button type="button" onClick={copy} aria-label={`Copy ${label}`}
        className="absolute right-2 top-2 flex items-center gap-1 rounded bg-slate-700 px-2 py-1 text-xs text-slate-100 hover:bg-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">
        {copied ? <Check size={12} aria-hidden /> : <Copy size={12} aria-hidden />}{copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

function Explain({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-slate-600 dark:text-slate-400">{children}</p>;
}

/** Advanced networking: put Istio on a Kubernetes cluster and control what goes in and what goes out. */
export default function IstioProject() {
  const clustersQ = useClusters();
  const [step, setStep] = useState(0);
  const [config, setConfig] = useState<IstioConfig>(DEFAULT_CONFIG);
  const [presetId, setPresetId] = useState("locked-egress");
  const [hostText, setHostText] = useState(DEFAULT_CONFIG.allowedHosts.join(", "));

  if (clustersQ.isLoading) return <Loading />;
  if (clustersQ.error) return <ErrorState error={clustersQ.error} />;
  const running = (clustersQ.data?.clusters ?? []).filter((c) => c.status === "active");
  const issues = problems(config);

  function pick(id: string) {
    const p = PRESETS.find((x) => x.id === id)!;
    setPresetId(id);
    setConfig(p.config);
    setHostText(p.config.allowedHosts.join(", "));
  }
  const edit = (patch: Partial<IstioConfig>) => { setConfig({ ...config, ...patch }); setPresetId("custom"); };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <Link className="text-sm text-slate-500 hover:underline" to="/projects">← All projects</Link>
        <h1 className="mt-1 text-2xl font-bold">Service mesh networking with Istio</h1>
        <Explain>
          A service mesh puts a small proxy next to every app, so you can decide who may call what, in both directions,
          without changing the apps. You'll lock down what comes in (ingress) and what goes out (egress).
        </Explain>
      </div>

      {running.length === 0 && (
        <Card>
          <p className="text-sm">This project runs on a Kubernetes cluster, and none is running yet. Build one first, then come back.</p>
          <div className="mt-3"><LinkButton to="/projects/kubernetes">Build a Kubernetes cluster</LinkButton></div>
        </Card>
      )}

      <ol className="flex flex-wrap gap-2" aria-label="Progress">
        {STEPS.map((label, i) => (
          <li key={label} aria-current={i === step ? "step" : undefined}>
            <button type="button" onClick={() => issues.length === 0 && setStep(i)} disabled={issues.length > 0 && i > 0}
              className={clsx("flex items-center gap-2 rounded-full border px-3 py-1 text-sm disabled:opacity-50",
                i < step && "border-green-300 bg-green-50 text-green-800 dark:border-green-900 dark:bg-green-950 dark:text-green-300",
                i === step && "border-indigo-400 bg-indigo-50 font-medium text-indigo-800 dark:border-indigo-700 dark:bg-indigo-950 dark:text-indigo-200",
                i > step && "border-slate-200 text-slate-500 dark:border-slate-800")}>
              {i < step ? <Check size={14} aria-label="done" /> : <span className="text-xs">{i + 1}</span>}{label}
            </button>
          </li>
        ))}
      </ol>

      <Card title="What your mesh will do"><div className="space-y-3"><MeshDiagram config={config} />
        <ul className="list-disc space-y-1 pl-5 text-sm">{summary(config).map((s) => <li key={s}>{s}</li>)}</ul></div></Card>

      {step === 0 && (
        <Card title="Design your policies">
          <div className="space-y-4">
            <div className="grid gap-3 md:grid-cols-2">
              {PRESETS.map((p) => (
                <button key={p.id} type="button" onClick={() => pick(p.id)} aria-pressed={presetId === p.id}
                  className={clsx("rounded-lg border bg-white p-3 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:bg-slate-900",
                    presetId === p.id ? "border-indigo-500" : "border-slate-200 hover:border-indigo-300 dark:border-slate-800")}>
                  <span className="flex items-center justify-between font-semibold">{p.title}
                    {p.badge && <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-normal text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">{p.badge}</span>}
                  </span>
                  <span className="mt-1 block text-sm text-slate-600 dark:text-slate-400">{p.blurb}</span>
                </button>
              ))}
            </div>
            <p className="text-sm font-medium">Or adjust it yourself</p>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Who may reach the app (ingress)">
                <select className={inputClass} value={config.ingress} onChange={(e) => edit({ ingress: e.target.value as IngressMode })}>
                  <option value="open">Anyone</option>
                  <option value="read-only">Anyone, read-only</option>
                  <option value="lan">Only my LAN</option>
                </select>
              </Field>
              <Field label="Where the app may call (egress)">
                <select className={inputClass} value={config.egress} onChange={(e) => edit({ egress: e.target.value as EgressMode })}>
                  <option value="allow-any">Any host</option>
                  <option value="registry-only">Only hosts I list</option>
                  <option value="via-gateway">Only hosts I list, through an egress gateway</option>
                </select>
              </Field>
              {config.ingress === "lan" && (
                <Field label="Your LAN range" hint="For example 192.168.1.0/24.">
                  <input className={inputClass} value={config.lanCidr} onChange={(e) => edit({ lanCidr: e.target.value.trim() })} />
                </Field>
              )}
              {config.egress !== "allow-any" && (
                <Field label="Allowed outside hosts" hint="Separate with commas or spaces.">
                  <input className={inputClass} value={hostText} onChange={(e) => { setHostText(e.target.value); edit({ allowedHosts: parseHosts(e.target.value) }); }} />
                </Field>
              )}
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={config.strictMtls} onChange={(e) => edit({ strictMtls: e.target.checked })} />
              Require mutual TLS between workloads
            </label>
            {issues.length > 0 && <ul className="space-y-1 text-sm text-amber-800 dark:text-amber-300" role="status">{issues.map((p) => <li key={p}>{p}</li>)}</ul>}
            <Button disabled={issues.length > 0} onClick={() => setStep(1)}>Next: install Istio</Button>
          </div>
        </Card>
      )}

      {step === 1 && (
        <Step title="Install Istio" back={() => setStep(0)} next={() => setStep(2)}>
          <Explain>
            Run these on a computer that can reach your cluster with <code>kubectl</code>. The first command fetches Istio's command-line tool;
            the second installs it, trimmed to fit a node. It needs about 1 GB of free memory on the control plane.
          </Explain>
          <CopyBlock label="download command" text={DOWNLOAD_COMMAND} />
          <CopyBlock label="install command" text={installCommand(config)} />
          <Explain>Then check it: <code>kubectl -n istio-system get pods</code> should show <code>istiod</code> and the gateways as Running.</Explain>
        </Step>
      )}

      {step === 2 && (
        <Step title="Deploy a sample app" back={() => setStep(1)} next={() => setStep(3)}>
          <Explain>
            This makes a <code>{`shop`}</code> namespace with a <code>web</code> app and a <code>client</code> pod for testing outbound calls.
            The <code>istio-injection</code> label is what adds the proxy to each pod. Save it as <code>app.yaml</code> and run <code>kubectl apply -f app.yaml</code>.
          </Explain>
          <CopyBlock label="app manifest" text={APP_MANIFEST} />
          <Explain>Each pod should show <code>2/2</code> containers: your app plus the Istio proxy.</Explain>
        </Step>
      )}

      {step === 3 && (
        <Step title="Control what comes in" back={() => setStep(2)} next={() => setStep(4)}>
          <Explain>First open the front door, then add the rules. The gateway is the one place outside traffic enters; the policy decides who gets through.</Explain>
          <CopyBlock label="gateway port commands" text={EXPOSE_GATEWAY_COMMAND} />
          <p className="text-sm font-medium">Routing: send outside traffic to the app</p>
          <CopyBlock label="routing manifest" text={ROUTING_MANIFEST} />
          <p className="text-sm font-medium">Policy for your design</p>
          <CopyBlock label="ingress policy manifest" text={ingressManifest(config)} />
          {config.ingress === "lan" && <Explain>The gateway sees your real address because the command above keeps the original source. Connect to the node that runs the gateway pod (<code>kubectl -n istio-system get pod -o wide</code>).</Explain>}
        </Step>
      )}

      {step === 4 && (
        <Step title="Control what goes out" back={() => setStep(3)} next={() => setStep(5)}>
          <Explain>
            {config.egress === "allow-any"
              ? "Your design lets pods call anywhere, so there's nothing to apply. Go back and pick a locked-down preset to see Istio block outside calls."
              : "With the install setting from step 2, Istio refuses every outside host it doesn't know. Each ServiceEntry below introduces one host you allow."}
            {config.egress === "via-gateway" && " The Gateway and VirtualService rules then send those calls through one egress gateway, so there is a single place to watch and control them."}
          </Explain>
          <CopyBlock label="egress manifest" text={egressManifest(config)} />
        </Step>
      )}

      {step === 5 && (
        <Card title="Prove it works">
          <div className="space-y-4">
            <Explain>Replace <code>{"<node-ip>"}</code> and <code>{"<node-port>"}</code> with a node's address and the port from step 4.</Explain>
            {checks(config).map((c) => (
              <div key={c.title} className="space-y-1">
                <p className="text-sm font-medium">{c.title}</p>
                <CopyBlock label={c.title} text={c.command} />
                <p className="text-sm text-slate-600 dark:text-slate-400">You should see: <strong>{c.expect}</strong></p>
              </div>
            ))}
            <details className="text-sm">
              <summary className="cursor-pointer font-medium">Take it apart</summary>
              <div className="mt-2 space-y-2"><Explain>Remove everything this project installed:</Explain><CopyBlock label="cleanup commands" text={CLEANUP_COMMAND} /></div>
            </details>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setStep(4)}>Back</Button>
              <Button variant="outline" onClick={() => setStep(0)}>Try another design</Button>
              <LinkButton to="/projects">Pick your next project</LinkButton>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

function Step({ title, children, back, next }: { title: string; children: React.ReactNode; back: () => void; next: () => void }) {
  return (
    <Card title={title}>
      <div className="space-y-3">
        {children}
        <div className="flex gap-2"><Button variant="outline" onClick={back}>Back</Button><Button onClick={next}>Next</Button></div>
      </div>
    </Card>
  );
}
