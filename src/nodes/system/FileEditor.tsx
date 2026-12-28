import { useState } from "react";
import { useApplySystemChange, usePlanSystemChange, type FileContentResponse, type SystemChangeRequest } from "@/api/hooks";
import { Button } from "@/components/ui";
import { ChangeOutcome, ChangePlan, PlanError } from "./NodeSystem";

/** One row of a line diff: unchanged, added or removed. */
export interface DiffRow { op: " " | "+" | "-"; text: string }

const MAX_DIFF_LINES = 2000;

/** The lines of a text; a final line break does not make an empty last line. */
export function linesOf(t: string): string[] {
  if (t === "") return [];
  const l = t.split("\n");
  if (l[l.length - 1] === "") l.pop();
  return l;
}

/** A line diff of two texts, or null when they are too long to compare here. */
export function diffRows(before: string, after: string): DiffRow[] | null {
  const a = linesOf(before);
  const b = linesOf(after);
  if (a.length > MAX_DIFF_LINES || b.length > MAX_DIFF_LINES) return null;
  const w = b.length + 1;
  const t = new Uint16Array((a.length + 1) * w);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      t[i * w + j] = a[i] === b[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
    }
  }
  const out: DiffRow[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { out.push({ op: " ", text: a[i] }); i++; j++; }
    else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) { out.push({ op: "-", text: a[i] }); i++; }
    else { out.push({ op: "+", text: b[j] }); j++; }
  }
  for (; i < a.length; i++) out.push({ op: "-", text: a[i] });
  for (; j < b.length; j++) out.push({ op: "+", text: b[j] });
  return out;
}

/** Keeps the changed rows and `ctx` unchanged rows around them; a longer run of unchanged rows becomes one gap marker. */
export function withContext(rows: DiffRow[], ctx = 2): (DiffRow | { gap: number })[] {
  const keep = rows.map((r, i) => r.op !== " " || rows.slice(Math.max(0, i - ctx), i + ctx + 1).some((x) => x.op !== " "));
  const out: (DiffRow | { gap: number })[] = [];
  let skipped = 0;
  rows.forEach((r, i) => {
    if (keep[i]) {
      if (skipped) out.push({ gap: skipped });
      skipped = 0;
      out.push(r);
    } else skipped++;
  });
  if (skipped) out.push({ gap: skipped });
  return out;
}

/** The request that saves a file: the opened text's checksum rides along so a file changed since then is not overwritten. */
export function saveRequest(file: FileContentResponse, text: string, ack: boolean): SystemChangeRequest {
  return { kind: "file", file_action: "write", file_path: file.path, file_content: text, file_base_sha256: file.sha256 ?? "", ack_risk: ack };
}

export function DiffView({ before, after }: { before: string; after: string }) {
  const rows = diffRows(before, after);
  if (!rows) return <p className="text-xs text-slate-400">{`This text is too long to compare line by line: ${linesOf(before).length} lines before, ${linesOf(after).length} after.`}</p>;
  const shown = withContext(rows);
  if (!rows.some((r) => r.op !== " ")) return <p className="text-xs text-slate-400">No line changes.</p>;
  return (
    <pre className="max-h-72 overflow-auto rounded border border-slate-700 bg-slate-950 p-2 text-xs" aria-label="Changes">
      {shown.map((r, i) => "gap" in r
        ? <div key={i} className="text-slate-500">{`… ${r.gap} unchanged lines`}</div>
        : <div key={i} className={r.op === "+" ? "text-emerald-300" : r.op === "-" ? "text-rose-300" : "text-slate-400"}>{`${r.op} ${r.text}`}</div>)}
    </pre>
  );
}

/** Edit and save a text file (admins only). The page shows the line changes and the node's own review, and saving restarts nothing. */
export function FileEditor({ nodeId, file }: { nodeId: number; file: FileContentResponse }) {
  const original = file.content ?? "";
  const [text, setText] = useState(original);
  const [ack, setAck] = useState(false);
  const plan = usePlanSystemChange(nodeId);
  const apply = useApplySystemChange(nodeId);
  const changed = text !== original;
  const needsTick = !!plan.data?.needs_ack;
  const edit = (v: string) => { setText(v); setAck(false); plan.reset(); apply.reset(); };
  return (
    <div className="mt-3 space-y-2">
      <textarea
        className="h-64 w-full rounded border border-slate-700 bg-slate-950 p-2 font-mono text-xs text-slate-100"
        aria-label={`Edit ${file.path ?? "file"}`}
        spellCheck={false}
        value={text}
        onChange={(e) => edit(e.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={!changed || plan.isPending} onClick={() => plan.mutate(saveRequest(file, text, ack))}>Review the change</Button>
        <Button variant="outline" disabled={!changed} onClick={() => edit(original)}>Undo my edits</Button>
      </div>
      {plan.error && <PlanError error={plan.error} />}
      {plan.data && changed && (
        <>
          <DiffView before={original} after={text} />
          <ChangePlan plan={plan.data} busy={apply.isPending} blocked={needsTick && !ack} onApply={() => apply.mutate(saveRequest(file, text, ack))} />
          {needsTick && !plan.data.refused && (
            <label className="flex items-start gap-2 text-sm text-amber-300">
              <input type="checkbox" checked={ack} onChange={(e) => { setAck(e.target.checked); apply.reset(); }} />
              <span>{`I read the warnings: a mistake in ${file.path} can stop the node or lock everyone out.`}</span>
            </label>
          )}
        </>
      )}
      <ChangeOutcome result={apply.data} error={apply.error} />
    </div>
  );
}
