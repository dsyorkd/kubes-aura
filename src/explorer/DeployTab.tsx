import { useState } from "react";
import { Button, Card, ErrorState, Field, inputClass } from "@/components/ui";
import { useApplyManifest } from "./hooks";
import { SAMPLE_MANIFEST } from "./presets";

/** Paste any Kubernetes YAML and apply it, the same as `kubectl apply --server-side`. */
export default function DeployTab({ clusterId, namespaces }: { clusterId: number; namespaces: string[] }) {
  const [manifest, setManifest] = useState(SAMPLE_MANIFEST);
  const [namespace, setNamespace] = useState("default");
  const apply = useApplyManifest(clusterId);

  return (
    <Card title="Apply a manifest">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); apply.mutate({ manifest, namespace }); }}>
        <Field label="YAML" hint="One or many objects, separated by ---. Anything you can kubectl apply works here, including CRDs and then their resources.">
          <textarea className={`${inputClass} h-80 font-mono text-xs`} value={manifest} spellCheck={false}
            onChange={(e) => setManifest(e.target.value)} />
        </Field>
        <Field label="Namespace" hint="Used for objects that don't name one.">
          <input className={inputClass} list="namespaces" value={namespace} onChange={(e) => setNamespace(e.target.value)} />
          <datalist id="namespaces">{namespaces.map((n) => <option key={n} value={n} />)}</datalist>
        </Field>
        <Button type="submit" disabled={apply.isPending || !manifest.trim()}>{apply.isPending ? "Applying…" : "Apply"}</Button>
      </form>
      {apply.error && <div className="mt-4"><ErrorState error={apply.error} /></div>}
      {apply.data && (
        <ul className="mt-4 space-y-1 text-sm" aria-label="Applied objects">
          {apply.data.map((o) => (
            <li key={`${o.kind}/${o.namespace ?? ""}/${o.name}`} className="font-mono">
              ✓ {o.kind.toLowerCase()}/{o.name}{o.namespace ? ` (${o.namespace})` : ""}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
