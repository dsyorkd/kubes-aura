import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useCreateCluster } from "@/api/hooks";
import { Button, Card, ErrorState, Field, inputClass } from "@/components/ui";

export default function NewCluster() {
  const nav = useNavigate();
  const create = useCreateCluster();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  function submit(e: FormEvent) {
    e.preventDefault();
    create.mutate({ name, description }, { onSuccess: (c) => nav(`/clusters/${c.id}`) });
  }

  return (
    <div className="max-w-xl space-y-6">
      <h1 className="text-2xl font-bold">New cluster</h1>
      <Card>
        <form onSubmit={submit} className="space-y-4">
          {create.error && <ErrorState error={create.error} />}
          <Field label="Name" hint="Letters, digits, dots, hyphens or underscores; up to 63 characters.">
            <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} required maxLength={63} />
          </Field>
          <Field label="Description">
            <input className={inputClass} value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          <Button type="submit" disabled={create.isPending}>{create.isPending ? "Creating…" : "Create cluster"}</Button>
        </form>
      </Card>
    </div>
  );
}
