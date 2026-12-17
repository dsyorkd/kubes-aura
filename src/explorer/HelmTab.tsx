import { useState } from "react";
import { Trash2 } from "lucide-react";
import type { HelmInstall } from "@/api/types";
import { useAuth } from "@/auth/AuthContext";
import { Button, Card, Empty, ErrorState, Field, inputClass, Loading, StatusBadge } from "@/components/ui";
import { useHelmReleases, useInstallChart, useRemoveChart } from "./hooks";
import { CHART_PRESETS, chartProblem } from "./presets";

const BLANK: HelmInstall = { name: "", chart: "", repo: "", version: "", namespace: "default", create_namespace: false, values: "" };

export default function HelmTab({ clusterId }: { clusterId: number }) {
  const releases = useHelmReleases(clusterId);
  const install = useInstallChart(clusterId);
  const remove = useRemoveChart(clusterId);
  const { can } = useAuth();
  const [form, setForm] = useState<HelmInstall>(BLANK);
  const problem = chartProblem(form);
  const set = (patch: Partial<HelmInstall>) => setForm((f) => ({ ...f, ...patch }));

  return (
    <div className="space-y-6">
      <Card title="Installed charts">
        {releases.isLoading ? <Loading /> : releases.error ? <ErrorState error={releases.error} /> : (releases.data ?? []).length === 0 ? <Empty>No Helm charts installed through the controller yet.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-slate-500">
                <tr><th className="py-2 pr-4">Release</th><th className="pr-4">Chart</th><th className="pr-4">Version</th><th className="pr-4">Namespace</th><th className="pr-4">Status</th><th /></tr>
              </thead>
              <tbody>
                {(releases.data ?? []).map((r) => (
                  <tr key={r.name} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="py-2 pr-4 font-mono">{r.name}</td>
                    <td className="pr-4">{r.chart}</td>
                    <td className="pr-4">{r.version || "latest"}</td>
                    <td className="pr-4">{r.namespace}</td>
                    <td className="pr-4">
                      <StatusBadge status={r.status === "deployed" ? "ready" : r.status === "failed" ? "failed" : "pending"} label={r.status} />
                      {r.message && <p className="mt-1 max-w-md break-words text-xs text-red-700 dark:text-red-300">{r.message}</p>}
                    </td>
                    <td className="text-right">
                      {can("admin") && (
                        <Button variant="outline" aria-label={`Remove ${r.name}`} disabled={remove.isPending}
                          onClick={() => { if (confirm(`Uninstall ${r.name}?`)) remove.mutate(r.name); }}><Trash2 size={14} /></Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {remove.error && <div className="mt-3"><ErrorState error={remove.error} /></div>}
      </Card>

      {can("admin") && (
        <Card title="Install a chart">
          <div className="mb-4 flex flex-wrap gap-2">
            {CHART_PRESETS.map((p) => (
              <button key={p.name} type="button" title={p.blurb} onClick={() => setForm({ ...BLANK, ...p })}
                className="rounded-full border border-slate-300 px-3 py-1 text-sm hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800">
                {p.title}
              </button>
            ))}
          </div>
          <form className="grid gap-4 md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (!problem) install.mutate(form); }}>
            <Field label="Release name"><input className={inputClass} value={form.name} onChange={(e) => set({ name: e.target.value })} /></Field>
            <Field label="Chart" hint="Name in the repository, or an oci:// or https:// chart URL."><input className={inputClass} value={form.chart} onChange={(e) => set({ chart: e.target.value })} /></Field>
            <Field label="Repository URL"><input className={inputClass} value={form.repo ?? ""} onChange={(e) => set({ repo: e.target.value })} /></Field>
            <Field label="Version" hint="Leave empty for the latest."><input className={inputClass} value={form.version ?? ""} onChange={(e) => set({ version: e.target.value })} /></Field>
            <Field label="Namespace"><input className={inputClass} value={form.namespace ?? ""} onChange={(e) => set({ namespace: e.target.value })} /></Field>
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <input type="checkbox" checked={!!form.create_namespace} onChange={(e) => set({ create_namespace: e.target.checked })} /> Create the namespace
            </label>
            <div className="md:col-span-2">
              <Field label="Values (YAML)" hint="Optional: the contents of a values.yaml.">
                <textarea className={`${inputClass} h-32 font-mono text-xs`} spellCheck={false} value={form.values ?? ""} onChange={(e) => set({ values: e.target.value })} />
              </Field>
            </div>
            <div className="md:col-span-2">
              <Button type="submit" disabled={install.isPending || problem !== null}>{install.isPending ? "Installing…" : "Install"}</Button>
              {form.name && problem && <span className="ml-3 text-sm text-slate-500">{problem}</span>}
            </div>
          </form>
          {install.error && <div className="mt-4"><ErrorState error={install.error} /></div>}
          {install.isSuccess && <p className="mt-4 text-sm text-green-700 dark:text-green-400">Install requested. The cluster pulls the chart now; watch its status above.</p>}
        </Card>
      )}
    </div>
  );
}
