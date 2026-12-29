import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  usePackageJob, usePackageVersions, useChangeRestorePoint, usePreviewRestore, useRestorePoints, useSaveRestorePoint, useStartRestore,
  type PackagePreview, type PackageVersion, type RestoreEntry, type RestorePoint,
} from "@/api/hooks";
import { ApiError } from "@/api/client";
import { Button, Card, CodeBlock, Empty, ErrorState, Loading, StatusBadge, fmtBytes, fmtTime } from "@/components/ui";
import { JobStatus, isAgentTooOld } from "./NodeSystem";

/** Where the version that is installed now could be had again, in words. */
export function oldSourceText(src: string): string {
  switch (src) {
    case "saved": return "a copy is kept on the node";
    case "cache": return "in the node's package cache";
    case "repo": return "from the repository";
    default: return "could not be put back";
  }
}

/** Is it likely that going back would be possible for this package? A package that cannot be put back is shown plainly. */
export const canGoBack = (p: PackageVersion) => p.old_source === "saved" || p.old_source === "cache" || p.old_source === "repo";

/** The packages of a restore point that can be put back: those with a copy kept or still in the repository. */
export const restorable = (p: RestorePoint): RestoreEntry[] => p.entries.filter((e) => e.saved);

/** The names to send for going back: the restorable entries that are ticked. */
export function chosenNames(p: RestorePoint, ticked: Record<string, boolean>): string[] {
  return restorable(p).filter((e) => ticked[e.name]).map((e) => e.name);
}

/** What the page says about a package whose upgrade or going back needs care. */
export function careNotes(p: { kernel_or_firmware?: boolean; migrates_data?: boolean }): string[] {
  const notes: string[] = [];
  if (p.kernel_or_firmware) notes.push("a kernel or firmware package: it changes how the node starts");
  if (p.migrates_data) notes.push("it changes its stored data when it upgrades, and going back does not undo that");
  return notes;
}

/** Who holds a restore point, in words: "rollout:12" is rollout 12. */
export function heldByText(by?: string): string {
  if (!by) return "held";
  const m = /^rollout:(.+)$/.exec(by);
  return m ? `held by rollout ${m[1]}` : `held by ${by}`;
}

/** Letting go of a held restore point, or removing one. A rollout that may still need it asks the person first, on the page. */
function ChangePanel({ nodeId, point }: { nodeId: number; point: RestorePoint }) {
  const change = useChangeRestorePoint(nodeId);
  const [asking, setAsking] = useState<"unpin" | "delete" | null>(null);
  const err = change.error;
  const needsConfirm = err instanceof ApiError && err.needsConfirm;
  const run = (action: "unpin" | "delete", confirm = false) => {
    setAsking(action);
    change.mutate({ ref: point.ref, action, confirm }, { onSuccess: () => setAsking(null) });
  };
  return (
    <div className="mt-2 space-y-2">
      <div className="flex flex-wrap gap-2">
        {point.pinned && <Button variant="outline" disabled={change.isPending} onClick={() => run("unpin")}>Let go of it</Button>}
        <Button variant="outline" disabled={change.isPending} onClick={() => run("delete")}>Delete this restore point</Button>
      </div>
      {needsConfirm && asking && (
        <div className="space-y-2 rounded-lg bg-amber-950/30 p-3 text-sm text-amber-200 ring-1 ring-inset ring-amber-700/50">
          <p>{err.message}</p>
          <div className="flex gap-2">
            <Button disabled={change.isPending} onClick={() => run(asking, true)}>{asking === "delete" ? "Delete it anyway" : "Let go of it anyway"}</Button>
            <Button variant="outline" onClick={() => { setAsking(null); change.reset(); }}>Cancel</Button>
          </div>
        </div>
      )}
      {err && !needsConfirm && <ErrorState error={err} />}
    </div>
  );
}

function Notes({ p }: { p: { kernel_or_firmware?: boolean; migrates_data?: boolean } }) {
  const notes = careNotes(p);
  return <>{notes.map((n) => <span key={n} className="ml-2 text-xs text-amber-300">{n}</span>)}</>;
}

/** What is installed and what an upgrade would bring, for the packages with an upgrade waiting. */
function VersionList({ nodeId }: { nodeId: number }) {
  const q = usePackageVersions(nodeId);
  if (q.isLoading) return <Loading />;
  if (q.error) return isAgentTooOld(q.error) ? <Empty>This node&apos;s agent is too old to show package versions. Update the agent on the node.</Empty> : <ErrorState error={q.error} />;
  const d = q.data;
  if (!d) return null;
  if (d.packages.length === 0) return <Empty>No package on this node has an upgrade waiting.</Empty>;
  return (
    <div>
      <ul className="divide-y divide-slate-800 text-sm">
        {d.packages.map((p) => (
          <li key={p.name} className="py-2">
            <span className="font-mono text-slate-100">{p.name}</span>
            <span className="ml-2 text-slate-400">{p.installed_version}{p.candidate_version ? ` → ${p.candidate_version}` : ""}</span>
            <span className={canGoBack(p) ? "ml-2 text-xs text-emerald-300" : "ml-2 text-xs text-rose-300"}>{oldSourceText(p.old_source)}</span>
            {p.security === "security" && <span className="ml-2 text-xs text-rose-300">security update</span>}
            {p.security === "unknown" && <span className="ml-2 text-xs text-amber-300">cannot tell if it is a security update</span>}
            <Notes p={p} />
            {p.protected_reason && <span className="ml-2 text-xs text-slate-500">kept as it is: {p.protected_reason}</span>}
          </li>
        ))}
      </ul>
      {d.truncated && <p className="mt-1 text-xs text-slate-500">Only the first packages are listed.</p>}
    </div>
  );
}

function SavePanel({ nodeId, supported }: { nodeId: number; supported: boolean }) {
  const list = useRestorePoints(nodeId);
  const save = useSaveRestorePoint(nodeId);
  const running = list.data?.save?.state === "running" || save.isPending;
  const s = list.data?.save;
  return (
    <div className="space-y-2">
      <p className="text-sm text-slate-400">
        Save a restore point before upgrading: it records the versions installed now and keeps a copy of each old package where it can,
        so the packages can be put back. The node keeps the newest two (plus any a rollout is holding, which count towards the size limit). Saving can take a few minutes.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={!supported || running} onClick={() => save.mutate(undefined)}>{running ? "Saving…" : "Save a restore point"}</Button>
        {s?.state === "succeeded" && !running && <span className="text-sm text-emerald-300">Saved {s.point?.ref}.</span>}
        {s?.state === "failed" && <span className="text-sm text-rose-300">Could not save: {s.error}</span>}
      </div>
      {save.error && <ErrorState error={save.error} />}
    </div>
  );
}

/** One restore point: what it holds, and going back to it with a dry run first. */
export function RestorePointView({ nodeId, point }: { nodeId: number; point: RestorePoint }) {
  const qc = useQueryClient();
  const entries = restorable(point);
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const [plan, setPlan] = useState<{ names: string[]; preview: PackagePreview } | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const preview = usePreviewRestore(nodeId);
  const start = useStartRestore(nodeId);
  const job = usePackageJob(nodeId, jobId);
  const names = chosenNames(point, ticked);
  const running = preview.isPending || start.isPending || job.data?.state === "running";
  const state = job.data?.state;
  // Reading the node's packages again once a job ends shows what changed.
  useEffect(() => { if (state && state !== "running") qc.invalidateQueries({ queryKey: ["nodes", nodeId, "system"] }); }, [state, qc, nodeId]);
  const review = () => { setPlan(null); setJobId(null); preview.mutate({ ref: point.ref, packages: names }, { onSuccess: (p) => setPlan({ names, preview: p }) }); };
  const go = () => {
    if (!plan) return;
    start.mutate({ ref: point.ref, packages: plan.names }, { onSuccess: (r) => { setPlan(null); setJobId(r.job_id); qc.removeQueries({ queryKey: ["nodes", nodeId, "system", "job"] }); } });
  };
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-mono text-slate-100">{point.ref}</span>
        <span className="text-slate-400">{fmtTime(point.created_at)}{point.bytes ? ` · ${fmtBytes(point.bytes)} kept` : ""} · {point.entries.length} package{point.entries.length === 1 ? "" : "s"}</span>
        {point.pinned && <StatusBadge status="provisioning" label={heldByText(point.pinned_by)} />}
      </div>
      <ul className="mt-2 space-y-1 text-sm">
        {point.entries.map((e) => (
          <li key={e.name} className="flex flex-wrap items-center gap-2">
            {e.saved ? (
              <label className="flex items-center gap-2">
                <input type="checkbox" aria-label={`Put ${e.name} back`} checked={!!ticked[e.name]} disabled={running}
                  onChange={(ev) => { setTicked({ ...ticked, [e.name]: ev.target.checked }); setPlan(null); }} />
                <span className="font-mono text-slate-100">{e.name}</span>
              </label>
            ) : <span className="font-mono text-slate-500">{e.name}</span>}
            <span className="text-slate-400">{`${e.old_version}${e.new_version ? ` (upgrade was ${e.new_version})` : ""}`}</span>
            {e.saved ? <span className="text-xs text-emerald-300">{e.source === "file" ? "copy kept" : "from the repository"}</span>
              : <span className="text-xs text-rose-300">{`cannot be put back${e.not_saved_reason ? `: ${e.not_saved_reason}` : ""}`}</span>}
            {e.saved && e.source === "repo" && e.not_saved_reason && <span className="text-xs text-slate-500">{`no copy kept: ${e.not_saved_reason}`}</span>}
          </li>
        ))}
      </ul>
      {entries.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          <Button variant="outline" disabled={running || names.length === 0} onClick={review}>Review going back</Button>
        </div>
      )}
      <ChangePanel nodeId={nodeId} point={point} />
      {preview.error && <ErrorState error={preview.error} />}
      {start.error && <ErrorState error={start.error} />}
      {plan && (
        <div className="mt-2 space-y-2 rounded-lg bg-slate-950/60 p-3 text-sm ring-1 ring-inset ring-slate-700/60">
          <p className="text-slate-200">Going back would put {plan.names.join(", ")} back to the versions in this restore point. Nothing else is changed: if the package manager would touch any other package, it is refused.</p>
          {plan.preview.refused && <p className="text-rose-300">{plan.preview.refused}</p>}
          {plan.preview.output.length > 0 && <CodeBlock label="Dry run" text={plan.preview.output.join("\n")} maxHeight />}
          <div className="flex gap-2">
            <Button disabled={running || !!plan.preview.refused || !plan.preview.simulated} onClick={go}>Go back</Button>
            <Button variant="outline" onClick={() => setPlan(null)}>Cancel</Button>
          </div>
        </div>
      )}
      {job.data && (
        <div className="mt-2 space-y-2">
          <div className="flex items-center gap-2 text-sm"><JobStatus state={job.data.state} error={job.data.error} /></div>
          <CodeBlock label="Package output" text={job.data.lines.join("\n")} maxHeight />
        </div>
      )}
      {job.error && <ErrorState error={job.error} />}
    </li>
  );
}

/** Versions, restore points and going back for one node's packages (apt and dnf). Admins only. */
export function PackageRestoreCard({ nodeId }: { nodeId: number }) {
  const q = useRestorePoints(nodeId);
  const body = () => {
    if (q.isLoading) return <Loading />;
    if (q.error) return isAgentTooOld(q.error) ? <Empty>This node&apos;s agent is too old for restore points. Update the agent on the node.</Empty> : <ErrorState error={q.error} />;
    const d = q.data;
    if (!d) return null;
    if (!d.supported) return <p className="text-sm text-slate-400">{d.unsupported_reason || `Restore points are not available with ${d.package_manager || "this package manager"}.`}</p>;
    return (
      <div className="space-y-4">
        <SavePanel nodeId={nodeId} supported />
        {d.points.length === 0 ? <Empty>No restore point is kept on this node yet.</Empty> : (
          <ul className="divide-y divide-slate-800">{d.points.map((p) => <RestorePointView key={p.ref} nodeId={nodeId} point={p} />)}</ul>
        )}
      </div>
    );
  };
  return (
    <Card title="Versions and restore points">
      <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">Upgrades waiting</h3>
      <VersionList nodeId={nodeId} />
      <h3 className="mb-1 mt-4 text-xs font-semibold uppercase tracking-wide text-slate-400">Restore points</h3>
      {body()}
    </Card>
  );
}
