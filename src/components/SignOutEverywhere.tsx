import { useState } from "react";
import { useAuth } from "@/auth/AuthContext";

/** Ends this account's sessions on every device, for when a device was lost or a sign-in may have been copied. */
export default function SignOutEverywhere() {
  const { logoutAll } = useAuth();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run() {
    setBusy(true);
    setError("");
    try {
      await logoutAll();
    } catch (e) {
      setError(`Could not sign out everywhere: ${e instanceof Error ? e.message : String(e)}. You are still signed in.`);
      setBusy(false);
    }
  }

  if (!asking) return <button onClick={() => setAsking(true)} className="mt-1 block py-1 text-xs text-slate-500 hover:text-cyan-300">Sign out everywhere</button>;
  return (
    <div role="group" aria-label="Sign out everywhere" className="mt-1 space-y-1 text-xs text-slate-400">
      <p>End every session of this account, on every device?</p>
      <div className="flex gap-3">
        <button onClick={run} disabled={busy} className="text-rose-300 hover:underline disabled:opacity-50">{busy ? "Ending…" : "Yes, sign out everywhere"}</button>
        <button onClick={() => setAsking(false)} disabled={busy} className="hover:underline">Cancel</button>
      </div>
      {error && <p role="alert" className="text-rose-300">{error}</p>}
    </div>
  );
}
