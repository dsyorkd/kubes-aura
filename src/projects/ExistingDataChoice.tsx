import { useState } from "react";
import { Button, Field, inputClass } from "@/components/ui";

/**
 * Shown when a node still has data from an earlier build. A new build makes a new password, but the old data keeps
 * the old one, so the site would not open it. The person says which way to go; nothing is ever deleted.
 */
export function ExistingDataChoice({ parts, onReuse, onFresh }: { parts: string[]; onReuse: (password: string) => void; onFresh: () => void }) {
  const [password, setPassword] = useState("");
  return (
    <div role="alert" className="space-y-3 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200">
      <p className="font-medium">{parts.join(", ")} still {parts.length === 1 ? "has" : "have"} data from an earlier build.</p>
      <p>A new build makes a new password, and the old data keeps the old one, so it would not open. Choose what to do with it.</p>
      <div className="space-y-2">
        <Field label="Reuse the data" hint="Needs the password it was made with. We never kept it, so type it in.">
          <input className={inputClass} type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Button disabled={password.length < 8} onClick={() => onReuse(password)}>Reuse it with this password</Button>
      </div>
      <div className="space-y-2">
        <p>Or start fresh: the old data is moved aside on the node, kept and not deleted, and the new build uses the new password.</p>
        <Button variant="outline" onClick={onFresh}>Move it aside and start fresh</Button>
      </div>
    </div>
  );
}
