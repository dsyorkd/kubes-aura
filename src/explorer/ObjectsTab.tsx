import { confirmDialog, numberDialog } from "@/components/dialogs";
import { useMemo, useState } from "react";
import { Pencil, RefreshCw, Scaling, Trash2, Lock, Unlock } from "lucide-react";
import type { KubeObject, KubeResourceRef } from "@/api/types";
import { useAuth } from "@/auth/AuthContext";
import { DataGrid } from "@/components/display";
import { Button, Card, Empty, ErrorState, fmtTime, inputClass, Loading } from "@/components/ui";
import { useApplyManifest, useObjectAction, useObjects, useObjectYAML, useResourceTypes } from "./hooks";
import { canRestart, canScale, DEFAULT_KIND, groupKinds, isNodes, kindKey, sameKind } from "./kinds";

/** Browse any kind the cluster serves, read and edit its YAML, and run the usual operations on it. */
export default function ObjectsTab({ clusterId, namespace }: { clusterId: number; namespace: string }) {
  const types = useResourceTypes(clusterId);
  const [kind, setKind] = useState<KubeResourceRef>(DEFAULT_KIND);
  const [editing, setEditing] = useState<KubeObject | null>(null);
  const meta = (types.data ?? []).find((t) => sameKind(t, kind));
  const namespaced = meta?.namespaced ?? true;
  const ns = namespaced ? namespace : "";
  const objects = useObjects(clusterId, kind, ns);
  const action = useObjectAction(clusterId, kind);
  const { can } = useAuth();
  const groups = useMemo(() => groupKinds(types.data ?? []), [types.data]);

  const rows = objects.data ?? [];
  const pick = (key: string) => {
    const t = (types.data ?? []).find((x) => kindKey(x) === key);
    if (t) { setKind({ group: t.group, version: t.version, resource: t.resource }); setEditing(null); }
  };
  const option = (t: { group: string; version: string; resource: string; kind: string }) =>
    <option key={kindKey(t)} value={kindKey(t)}>{t.kind}{t.group ? ` (${t.group})` : ""}</option>;

  const run = async (o: KubeObject, a: Parameters<typeof action.mutate>[0]["action"], ask?: { title: string; message: string; label: string; danger?: boolean }) => {
    if (ask && !(await confirmDialog({ title: ask.title, message: ask.message, confirmLabel: ask.label, danger: ask.danger }))) return;
    action.mutate({ obj: o, action: a });
  };
  const scale = async (o: KubeObject) => {
    const n = await numberDialog({
      title: "Scale", message: `Scale ${o.name} to how many replicas?`, confirmLabel: "Scale",
      number: { label: "Replicas", initial: 1, min: 0, max: 1000 },
    });
    if (n !== null) run(o, { kind: "scale", replicas: n });
  };

  return (
    <div className="space-y-6">
      <Card>
        <div className="flex flex-wrap items-end gap-3 text-sm">
          <label>Kind
            <select className={inputClass} value={kindKey(kind)} onChange={(e) => pick(e.target.value)} aria-label="Kind">
              {types.isLoading && <option value={kindKey(kind)}>Loading…</option>}
              <optgroup label="Common">{groups.common.map(option)}</optgroup>
              {groups.other.length > 0 && <optgroup label="Everything else">{groups.other.map(option)}</optgroup>}
            </select>
          </label>
          {!namespaced && <span className="pb-2 text-slate-500">Not namespaced: the namespace filter does not apply.</span>}
        </div>
      </Card>
      {types.error && <ErrorState error={types.error} />}
      {action.error && <ErrorState error={action.error} />}
      {editing && <Editor key={`${editing.namespace}/${editing.name}`} clusterId={clusterId} kind={kind} obj={editing} onClose={() => setEditing(null)} />}
      <Card>
        {objects.isLoading ? <Loading /> : objects.error ? <ErrorState error={objects.error} /> : rows.length === 0 ? <Empty>Nothing found.</Empty> : (
          <DataGrid rows={rows} rowKey={(o) => `${o.namespace ?? ""}/${o.name}`} pageSize={50}
            searchText={(o) => `${o.namespace ?? ""} ${o.name}`} columns={[
            { header: "Name", mono: true, sort: (o) => o.name, cell: (o) => o.name },
            { header: "Namespace", sort: (o) => o.namespace ?? "", cell: (o) => o.namespace || "–" },
            { header: "Created", sort: (o) => o.created_at, cell: (o) => <span className="text-slate-500">{fmtTime(o.created_at)}</span> },
            { header: "", action: true, cell: (o) => can("operator") && (
              <span className="inline-flex flex-wrap justify-end gap-1">
                <Button variant="outline" aria-label={`YAML of ${o.name}`} onClick={() => setEditing(o)}><Pencil size={14} /> YAML</Button>
                {canScale(kind) && <Button variant="outline" aria-label={`Scale ${o.name}`} disabled={action.isPending} onClick={() => scale(o)}><Scaling size={14} /> Scale</Button>}
                {canRestart(kind) && <Button variant="outline" aria-label={`Restart ${o.name}`} disabled={action.isPending}
                  onClick={() => run(o, { kind: "restart" }, { title: "Restart", message: `Restart ${o.name}? Its pods are replaced one at a time.`, label: "Restart" })}><RefreshCw size={14} /> Restart</Button>}
                {can("admin") && isNodes(kind) && (
                  <>
                    <Button variant="outline" aria-label={`Cordon ${o.name}`} disabled={action.isPending}
                      onClick={() => run(o, { kind: "cordon", schedulable: false }, { title: "Cordon node", message: `Cordon ${o.name}? No new pods will be placed on it.`, label: "Cordon" })}><Lock size={14} /></Button>
                    <Button variant="outline" aria-label={`Uncordon ${o.name}`} disabled={action.isPending}
                      onClick={() => run(o, { kind: "cordon", schedulable: true })}><Unlock size={14} /></Button>
                  </>
                )}
                {can("admin") && <Button variant="outline" aria-label={`Delete ${o.name}`} disabled={action.isPending}
                  onClick={() => run(o, { kind: "delete" }, { title: "Delete object", message: `Delete ${meta?.kind ?? kind.resource} ${o.name}? This cannot be undone.`, label: "Delete", danger: true })}><Trash2 size={14} /></Button>}
              </span>
            ) },
          ]} />
        )}
      </Card>
    </div>
  );
}

/** Edit one object's YAML. Saving applies it (an admin action), like kubectl apply. */
function Editor({ clusterId, kind, obj, onClose }: { clusterId: number; kind: KubeResourceRef; obj: KubeObject; onClose: () => void }) {
  const yaml = useObjectYAML(clusterId, kind, obj.namespace ?? "", obj.name);
  const apply = useApplyManifest(clusterId);
  const { can } = useAuth();
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? yaml.data ?? "";
  const hidden = text.includes("<hidden>");

  return (
    <Card title={`${obj.namespace ? `${obj.namespace}/` : ""}${obj.name}`} action={<Button variant="outline" onClick={onClose}>Close</Button>}>
      {yaml.isLoading ? <Loading /> : yaml.error ? <ErrorState error={yaml.error} /> : (
        <div className="space-y-3">
          <textarea aria-label="Object YAML" className={`${inputClass} h-96 font-mono text-xs`} spellCheck={false} readOnly={!can("admin")}
            value={text} onChange={(e) => setDraft(e.target.value)} />
          {hidden && <p className="text-xs text-amber-400">Secret values are hidden here and cannot be saved from this editor; use Deploy YAML with the real values.</p>}
          {can("admin") && (
            <div className="flex items-center gap-3">
              <Button disabled={apply.isPending || draft === null || hidden}
                onClick={() => apply.mutate({ manifest: text, namespace: obj.namespace ?? "" }, { onSuccess: () => setDraft(null) })}>
                {apply.isPending ? "Saving…" : "Save"}
              </Button>
              {apply.isSuccess && <span role="status" className="text-sm text-emerald-400">Saved.</span>}
            </div>
          )}
          {apply.error && <ErrorState error={apply.error} />}
        </div>
      )}
    </Card>
  );
}
