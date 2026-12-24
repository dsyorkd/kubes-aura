import { useState } from "react";
import { useDeployApp } from "@/api/hooks";
import type { PiNode } from "@/api/types";
import { Button, Field, inputClass } from "@/components/ui";
import { buildProblems, webOnlySettings, type NodePart } from "./nodeBuild";
import { messageOf } from "./removeInOrder";

/**
 * A database is running and no web server is. This happens after a reload in the middle of a build, or after the site was
 * removed. The database password is asked for again: the controller never keeps it, and it is sent once and not stored.
 */
export function AddWebServer({ db, nodes }: { db: NodePart; nodes: PiNode[] }) {
  const deploy = useDeployApp();
  const others = nodes.filter((n) => n.id !== db.node.id);
  const [form, setForm] = useState({ nodeId: others[0]?.id ?? 0, database: "app", user: "app", webPort: "8082" });
  const [password, setPassword] = useState("");
  const set = (p: Partial<typeof form>) => setForm((f) => ({ ...f, ...p }));
  const problems = buildProblems({ ...form, lbPort: "", password: "placeholder1", replPassword: "placeholder1" }, false);
  if (others.length === 0) problems.push("There is no other node to put the web server on.");
  if (password === "") problems.push("Enter the database password. It was shown once when the database was built.");

  return (
    <div className="space-y-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
      <p className="font-medium">The web server was not started. Add it to the database on {db.node.name}.</p>
      <p className="text-slate-600 dark:text-slate-400">This happens when the page was reloaded during a build, or the site was removed. Nothing here is stored: the password is sent once to the node.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Web server node">
          <select className={inputClass} value={form.nodeId} onChange={(e) => set({ nodeId: Number(e.target.value) })}>
            {others.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
          </select>
        </Field>
        <Field label="Web server port"><input className={inputClass} inputMode="numeric" value={form.webPort} onChange={(e) => set({ webPort: e.target.value })} /></Field>
        <Field label="Database name"><input className={inputClass} value={form.database} onChange={(e) => set({ database: e.target.value })} /></Field>
        <Field label="Database user"><input className={inputClass} value={form.user} onChange={(e) => set({ user: e.target.value })} /></Field>
      </div>
      <Field label="Database password">
        <input className={inputClass} type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      {problems.length > 0 && <ul role="alert" className="list-disc pl-5 text-amber-700 dark:text-amber-400">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
      {deploy.error && <p role="alert" className="text-red-700 dark:text-red-400">The web server could not be started: {messageOf(deploy.error)}</p>}
      <Button disabled={problems.length > 0 || deploy.isPending} onClick={() => deploy.mutate({ nodeId: form.nodeId, app: "wordpress", settings: webOnlySettings(db, form, password) })}>
        {deploy.isPending ? "Starting…" : "Add the web server"}
      </Button>
    </div>
  );
}
