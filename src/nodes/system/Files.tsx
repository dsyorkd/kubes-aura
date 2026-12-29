import { useState } from "react";
import { useNodeFile, useNodeFiles, type FileContentResponse, type FileEntryInfo, type FilesResponse } from "@/api/hooks";
import { Button, Card, CodeBlock, Empty, ErrorState, fmtBytes } from "@/components/ui";
import { FileEditor } from "./FileEditor";
import { LatestChange, isAgentTooOld } from "./NodeSystem";

/** The folder above a path ("/" stays "/"). */
export function parentPath(p: string): string {
  const i = p.lastIndexOf("/");
  return i <= 0 ? "/" : p.slice(0, i);
}

/** A name inside a folder. */
export function joinPath(dir: string, name: string): string {
  return dir === "/" ? `/${name}` : `${dir}/${name}`;
}

/** The folders on the way to a path, each with its own path, for the breadcrumb. */
export function crumbs(p: string): { name: string; path: string }[] {
  const out = [{ name: "/", path: "/" }];
  let at = "";
  for (const part of p.split("/").filter(Boolean)) {
    at += `/${part}`;
    out.push({ name: part, path: at });
  }
  return out;
}

/** Permission bits as the four octal digits people read, from the number the node sends. */
export function modeText(mode?: number): string {
  return `0${((mode ?? 0) & 0o777).toString(8).padStart(3, "0")}`;
}

const KINDS: Record<string, string> = { dir: "folder", file: "file", link: "link", other: "special" };

/** What a list row says about its kind; anything unknown is "special". */
export const kindText = (k?: string) => KINDS[k ?? ""] ?? "special";

function EntryRow({ e, dir, onOpen }: { e: FileEntryInfo; dir: string; onOpen: (path: string, kind: string) => void }) {
  const path = joinPath(dir, e.name ?? "");
  const openable = !e.hidden && (e.kind === "dir" || e.kind === "file" || e.kind === "link");
  return (
    <tr className="border-b border-slate-800 last:border-0">
      <td className="py-1 pr-2">
        {openable ? <button type="button" className="text-indigo-300 underline" onClick={() => onOpen(path, e.kind ?? "")}>{`${e.name}${e.kind === "dir" ? "/" : ""}`}</button> : <span className="text-slate-400">{e.name}</span>}
        {e.kind === "link" && e.link_target && <span className="ml-2 text-xs text-slate-500">{`→ ${e.link_target}`}</span>}
        {e.hidden && <span className="ml-2 text-xs text-amber-300">hidden: holds secrets</span>}
      </td>
      <td className="pr-2 text-xs text-slate-400">{kindText(e.kind)}</td>
      <td className="pr-2 text-right text-xs text-slate-300">{e.kind === "file" ? fmtBytes(e.size ?? 0) : ""}</td>
      <td className="pr-2 font-mono text-xs text-slate-400">{modeText(e.mode)}</td>
      <td className="text-xs text-slate-400">{`${e.owner ?? ""}:${e.group ?? ""}`}</td>
    </tr>
  );
}

export function FolderView({ data, path, onOpen }: { data: FilesResponse; path: string; onOpen: (path: string, kind: string) => void }) {
  const rows = data.entries ?? [];
  if (data.refused) return <p className="text-sm text-amber-300">{data.refused}</p>;
  if (rows.length === 0) return <Empty>This folder is empty.</Empty>;
  return (
    <>
      <table className="w-full text-sm">
        <thead><tr className="text-left text-xs text-slate-500"><th>Name</th><th>Kind</th><th className="text-right">Size</th><th>Mode</th><th>Owner</th></tr></thead>
        <tbody>{rows.map((e) => <EntryRow key={e.name} e={e} dir={path} onOpen={onOpen} />)}</tbody>
      </table>
      {data.truncated && <p className="mt-1 text-xs text-slate-500">{`Only the first ${rows.length} entries are listed.`}</p>}
    </>
  );
}

/** What is said about a file the page cannot show or change, or an empty string. */
export function fileNotice(f: FileContentResponse): string {
  if (f.unreadable) return f.unreadable;
  return "";
}

export function FileView({ data, onOpenTarget, nodeId }: { data: FileContentResponse; onOpenTarget: (p: string) => void; nodeId?: number }) {
  const notice = fileNotice(data);
  const [editing, setEditing] = useState(false);
  return (
    <div className="space-y-2">
      <p className="font-mono text-sm text-slate-100">{data.path}</p>
      <p className="text-xs text-slate-400">{`${fmtBytes(data.size ?? 0)} · ${modeText(data.mode)} · ${data.owner ?? ""}:${data.group ?? ""}`}{data.sha256 ? ` · sha256 ${data.sha256.slice(0, 12)}…` : ""}</p>
      {data.critical && <p className="text-xs text-amber-300">A mistake in this file can stop the node from starting or lock you out of it.</p>}
      {notice && <p className="text-sm text-amber-300">{notice}</p>}
      {data.kind === "link" && data.link_target?.startsWith("/") && <Button variant="outline" onClick={() => onOpenTarget(data.link_target!)}>{`Open ${data.link_target}`}</Button>}
      {!notice && !editing && <CodeBlock label={data.path ?? "file"} text={data.content ?? ""} maxHeight />}
      {!notice && nodeId !== undefined && !editing && data.can_edit && <Button variant="outline" onClick={() => setEditing(true)}>Edit this file</Button>}
      {!notice && data.can_edit === false && data.edit_refusal && <p className="text-xs text-slate-400">{`Not edited here: ${data.edit_refusal}`}</p>}
      {editing && nodeId !== undefined && <FileEditor nodeId={nodeId} file={data} />}
    </div>
  );
}

/** Browse a node's folders and read its text files (admins only). Secrets and anything that is not text are never shown. */
export function FilesCard({ nodeId }: { nodeId: number }) {
  const [dir, setDir] = useState("/");
  const [file, setFile] = useState<string | null>(null);
  const list = useNodeFiles(nodeId, dir);
  const one = useNodeFile(nodeId, file);
  const go = (p: string, kind: string) => { if (kind === "dir") { setDir(p); setFile(null); } else setFile(p); };
  if (isAgentTooOld(list.error)) return <Card title="Files"><Empty>This node's agent is too old to browse files. Update the node first.</Empty></Card>;
  return (
    <div className="space-y-4">
    <LatestChange nodeId={nodeId} />
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Files">
        <nav className="mb-2 flex flex-wrap items-center gap-1 text-sm" aria-label="Folder">
          {crumbs(dir).map((c, i) => <button key={c.path} type="button" className="text-indigo-300 underline" onClick={() => { setDir(c.path); setFile(null); }}>{i === 0 ? "/" : c.name}</button>)}
          {dir !== "/" && <Button variant="outline" onClick={() => { setDir(parentPath(dir)); setFile(null); }}>Up</Button>}
        </nav>
        {list.isLoading ? <Empty>Listing the folder…</Empty> : list.error || !list.data ? <ErrorState error={list.error ?? new Error("No answer")} /> : <FolderView data={list.data} path={dir} onOpen={go} />}
        <p className="mt-2 text-xs text-slate-500">Files can be edited here; a save is a reviewed change that the node can roll back. Secrets (keys, password files, Wi-Fi passphrases), /proc, /sys, /dev and anything that is not text are never shown.</p>
      </Card>
      <Card title="File">
        {!file ? <Empty>Choose a file to read it.</Empty> : one.isLoading ? <Empty>Reading the file…</Empty> : one.error || !one.data ? <ErrorState error={one.error ?? new Error("No answer")} /> : <FileView key={file} data={one.data} nodeId={nodeId} onOpenTarget={(p) => setFile(p)} />}
      </Card>
    </div>
    </div>
  );
}
