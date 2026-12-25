import type { ReactNode } from "react";
import { Button, Card, LinkButton } from "@/components/ui";

/** The card for a project that needs a node before anything else. */
export function NeedNode({ canAdd }: { canAdd: boolean }) {
  return (
    <Card>
      <p className="text-sm">You need a node first. It takes one command to add.</p>
      <div className="mt-3">{canAdd ? <LinkButton to="/nodes/add">Add a node</LinkButton> : <p className="text-sm text-slate-500">Ask an administrator to add one.</p>}</div>
    </Card>
  );
}

/** A password the page made, shown once: it is held in memory only and is gone when the page is left or reloaded. */
export function PasswordOnce({ title, user, password, note, onSaved }: { title: string; user: string; password: string; note: ReactNode; onSaved: () => void }) {
  return (
    <Card title={title}>
      <p className="text-sm">Write this down now. For safety it is shown only here, and is gone once you reload or leave this page.</p>
      <p className="mt-2 text-sm">User: <code>{user}</code></p>
      <p className="mt-2 select-all rounded-md bg-slate-100 p-3 font-mono text-sm dark:bg-slate-800">{password}</p>
      <p className="mt-2 text-xs text-slate-500">{note}</p>
      <div className="mt-3"><Button variant="outline" onClick={onSaved}>I have saved it</Button></div>
    </Card>
  );
}

/** Shown when the node still holds settings from an earlier install: the person says which way to go. Nothing is deleted. */
export function KeptSettingsChoice({ what, disabled, onReuse, onFresh }: { what: string; disabled: boolean; onReuse: () => void; onFresh: () => void }) {
  return (
    <div role="alert" className="space-y-3 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200">
      <p className="font-medium">This node still has {what} from an earlier install.</p>
      <p>Your data is not touched either way. Reusing keeps it as it is; moving it aside keeps a copy on the node and starts clean. Either way you get a new password.</p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={disabled} onClick={onReuse}>Reuse what is there</Button>
        <Button variant="outline" disabled={disabled} onClick={onFresh}>Move it aside and start clean</Button>
      </div>
    </div>
  );
}
