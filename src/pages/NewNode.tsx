import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useCreateNode, type NewNode as NewNodeBody } from "@/api/hooks";
import { Button, Card, ErrorState, Field, inputClass } from "@/components/ui";

/** Manually register a node that already exists on the network. Joining via token is the preferred path. */
export default function NewNode() {
  const nav = useNavigate();
  const create = useCreateNode();
  const [form, setForm] = useState<NewNodeBody>({ name: "", ip_address: "", mac_address: "", role: "worker" });
  const set = <K extends keyof NewNodeBody>(k: K, v: NewNodeBody[K]) => setForm((f) => ({ ...f, [k]: v }));

  function submit(e: FormEvent) {
    e.preventDefault();
    create.mutate(form, { onSuccess: (n) => nav(`/nodes/${n.id}`) });
  }

  return (
    <div className="max-w-xl space-y-6">
      <h1 className="text-2xl font-bold">Register node manually</h1>
      <Card>
        <form onSubmit={submit} className="space-y-4">
          {create.error && <ErrorState error={create.error} />}
          <Field label="Name"><input className={inputClass} value={form.name} onChange={(e) => set("name", e.target.value)} required /></Field>
          <Field label="IP address"><input className={inputClass} value={form.ip_address} onChange={(e) => set("ip_address", e.target.value)} required placeholder="192.168.1.21" /></Field>
          <Field label="MAC address"><input className={inputClass} value={form.mac_address} onChange={(e) => set("mac_address", e.target.value)} required placeholder="dc:a6:32:00:00:01" /></Field>
          <Field label="Role">
            <select className={inputClass} value={form.role} onChange={(e) => set("role", e.target.value as NewNodeBody["role"])}>
              <option value="worker">worker</option>
              <option value="master">master</option>
            </select>
          </Field>
          <Button type="submit" disabled={create.isPending}>{create.isPending ? "Registering…" : "Register node"}</Button>
        </form>
      </Card>
    </div>
  );
}
