import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, X } from "lucide-react";
import type { NetObject, Suggestion } from "@/api/types";
import { Button, Field, inputClass } from "@/components/ui";
import { useSuggest } from "./hooks";
import { fieldsFor, KINDS, type ToolItem } from "./objects";

export interface ModalTarget {
  item: ToolItem;
  existing?: NetObject; // editing this object instead of adding one
  parentId?: number;
}

/** What the modal hands back; position is decided by the caller. */
export interface ModalResult {
  name: string; config: Record<string, unknown>; parent_id?: number;
  /** Editing only: what this edit changed, so it can be applied to the object as it is now and not to the copy the dialog opened with. */
  changes?: EditChanges;
}
export interface EditChanges { name?: string; parent_id?: number; set: Record<string, unknown>; remove: string[] }

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** What an edit changed compared with the object the dialog opened with. */
export function diffEdit(before: { name: string; parent_id?: number; config: Record<string, unknown> }, after: { name: string; parent_id?: number; config: Record<string, unknown> }): EditChanges {
  const set: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(after.config)) if (!(k in before.config) || !same(before.config[k], v)) set[k] = v;
  return {
    ...(after.name !== before.name ? { name: after.name } : {}),
    ...(after.parent_id !== before.parent_id ? { parent_id: after.parent_id } : {}),
    set,
    remove: Object.keys(before.config).filter((k) => !(k in after.config)),
  };
}

/** Applies an edit to the latest copy of the object, so changes made meanwhile to anything else are kept. */
export function applyEdit<T extends { name: string; parent_id?: number; config: Record<string, unknown> }>(latest: T, c: EditChanges): T {
  const config = { ...latest.config, ...c.set };
  for (const k of c.remove) delete config[k];
  return { ...latest, config, ...(c.name !== undefined ? { name: c.name } : {}), ...("parent_id" in c ? { parent_id: c.parent_id } : {}) };
}

/**
 * The config to save. When editing, only the fields that were changed are written, so lists and numbers the person did
 * not touch keep their type, and a field that was emptied is removed instead of keeping its old value.
 */
export function editedConfig(existing: Record<string, unknown> | undefined, values: Record<string, string>, edited: ReadonlySet<string>, isNumber: (key: string) => boolean): Record<string, unknown> {
  const config: Record<string, unknown> = { ...existing };
  for (const [k, v] of Object.entries(values)) {
    if (existing && !edited.has(k)) continue;
    if (v === "") { if (existing) delete config[k]; continue; }
    config[k] = isNumber(k) ? Number(v) : v;
  }
  return config;
}

const TYPED = new Set(["lb", "sdn", "service"]);

/**
 * Settings for one object. Values come pre-filled from the suggest endpoint
 * (free ranges, recommended options, node fit); every one can be changed.
 */
export default function ObjectModal({ target, onCancel, onSave, error }: {
  target: ModalTarget; onCancel: () => void; onSave: (r: ModalResult) => void; error?: string | null;
}) {
  const { item, existing, parentId } = target;
  const info = KINDS[item.kind];
  const suggest = useSuggest();
  const [name, setName] = useState(existing?.name ?? item.label);
  const [type, setType] = useState<string>(String(existing?.config.type ?? existing?.config.app ?? item.type ?? ""));
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(existing?.config ?? {}).map(([k, v]) => [k, String(v)])));
  const [sug, setSug] = useState<Suggestion | null>(null);

  const ask = (t: string, fill: boolean) =>
    suggest.mutate({ kind: item.kind, type: t || undefined, parent_id: parentId ?? existing?.parent_id }, {
      onSuccess: (s) => {
        setSug(s);
        if (!fill) return;
        setName(item.existingNodeId ? `${item.type} on node ${item.existingNodeId}` : existing?.name ?? s.name);
        setValues(Object.fromEntries(Object.entries(s.config).filter(([k]) => k !== "type" && k !== "app").map(([k, v]) => [k, Array.isArray(v) ? v.join(", ") : String(v)])));
        if (item.existingNodeId) setValues((v) => ({ ...v, node_id: String(item.existingNodeId), existing: "true" }));
      },
    });
  // Ask once when the modal opens.
  useEffect(() => { ask(type, !existing); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const fields = fieldsFor(item.kind);
  const [edited, setEdited] = useState<Set<string>>(new Set());
  const set = (k: string, v: string) => { setValues((s) => ({ ...s, [k]: v })); setEdited((e) => new Set(e).add(k)); };

  // Escape closes the dialog, like its Close button.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented) onCancel(); }; // something opened above that handled it first keeps it
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  function save() {
    const config = editedConfig(existing?.config, values, edited, (k) => fieldsFor(item.kind).find((f) => f.key === k)?.kind === "number" || k === "node_id");
    if (item.kind === "service") config.app = type;
    else if (TYPED.has(item.kind) && type) config.type = type;
    if (Array.isArray(sug?.config.announce_from) && !existing) config.announce_from = sug.config.announce_from;
    const result = { name: name.trim() || item.label, config, parent_id: parentId ?? existing?.parent_id };
    onSave(existing ? { ...result, changes: diffEdit(existing, result) } : result);
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label={`${existing ? "Edit" : "Add"} ${info?.label}`}>
      <div className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-2xl border border-violet-500/60 bg-slate-900 p-5 shadow-2xl shadow-black">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-white">{existing ? "Edit" : "Add"} {info?.label.toLowerCase()}{item.label !== info?.label ? ` · ${item.label}` : ""}</h2>
            {sug?.notes?.[0] && <p className="mt-1 text-xs text-slate-400">{sug.notes[0]}</p>}
          </div>
          <button onClick={onCancel} aria-label="Close" className="text-slate-400 hover:text-white"><X className="h-5 w-5" /></button>
        </div>

        <Field label="Name"><input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} maxLength={64} /></Field>

        {TYPED.has(item.kind) && item.kind !== "service" && sug?.options && (
          <Field label="Type">
            <select className={inputClass} value={type} onChange={(e) => { setType(e.target.value); ask(e.target.value, true); }}>
              {sug.options.map((o) => <option key={o.value} value={o.value}>{o.label}{o.recommended ? " (suggested)" : ""}</option>)}
            </select>
            <span className="mt-1 block text-xs text-slate-500">{sug.options.find((o) => o.value === type)?.reason}</span>
          </Field>
        )}

        {item.kind === "service" && (
          <>
            <Field label="Runs on">
              <select className={inputClass} value={values.node_id ?? ""} onChange={(e) => set("node_id", e.target.value)}>
                <option value="">Choose a node…</option>
                {sug?.fits?.map((f) => <option key={f.node_id} value={f.node_id}>{f.name}{f.fits ? "" : " (doesn't fit)"}</option>)}
              </select>
            </Field>
            <ul className="space-y-1 text-xs">
              {sug?.fits?.map((f) => (
                <li key={f.node_id} className={f.fits ? "text-slate-400" : "text-amber-300"}>
                  {f.fits ? <CheckCircle2 className="mr-1 inline h-3.5 w-3.5 text-emerald-400" /> : <AlertTriangle className="mr-1 inline h-3.5 w-3.5" />}
                  {f.name}: {f.reason}
                </li>
              ))}
            </ul>
          </>
        )}

        {fields.length > 0 && (
          <div className="grid grid-cols-2 gap-3">
            {fields.map((f) => (
              <Field key={f.key} label={f.label}>
                <input className={inputClass} type={f.kind === "number" ? "number" : "text"} value={values[f.key] ?? ""} onChange={(e) => set(f.key, e.target.value)} />
              </Field>
            ))}
          </div>
        )}

        {sug?.checks && sug.checks.length > 0 && (
          <ul className="space-y-1 rounded-lg bg-slate-950/60 p-3 text-sm">
            {sug.checks.map((c, i) => (
              <li key={i} className={c.ok ? "text-slate-300" : "text-amber-300"}>
                {c.ok ? <CheckCircle2 className="mr-1.5 inline h-4 w-4 text-emerald-400" /> : <AlertTriangle className="mr-1.5 inline h-4 w-4" />}{c.text}
              </li>
            ))}
          </ul>
        )}
        {suggest.isPending && <p className="text-xs text-slate-500">Working out sensible defaults…</p>}
        {suggest.isError && <p className="text-xs text-amber-300">Couldn't get suggestions; fill the values in yourself.</p>}

        {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onCancel}>Cancel</Button>
          <Button onClick={save}>{existing ? "Update plan" : "Add to plan"}</Button>
        </div>
      </div>
    </div>
  );
}
