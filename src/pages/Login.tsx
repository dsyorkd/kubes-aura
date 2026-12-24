import { useState, useSyncExternalStore, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { signOutNotice } from "@/api/client";
import { useAuth } from "@/auth/AuthContext";
import { Button, ErrorState, inputClass } from "@/components/ui";

export default function Login() {
  const { user, login } = useAuth();
  const nav = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from ?? "/";
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const sessionMayRemain = useSyncExternalStore(signOutNotice.subscribe, () => signOutNotice.shown, () => signOutNotice.shown);

  if (user) return <Navigate to={from} replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try { await login(username, password); nav(from, { replace: true }); }
    catch (err) { setError(err); }
    finally { setBusy(false); }
  }

  const input = inputClass;
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-700/60 bg-slate-900/70 p-7 shadow-glow backdrop-blur">
        <div className="space-y-1"><div className="font-mono text-xs uppercase tracking-[0.25em] text-cyan-300/80">control plane</div><h1 className="aurora-text text-2xl font-bold">Pi Controller</h1><p className="text-sm text-slate-400">Sign in to your fleet.</p></div>
        {sessionMayRemain && (
          <p role="status" className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-200">
            You are signed out here, but the controller could not be reached, so your session on it may still be valid until it expires. Sign in again when it is reachable and sign out to end it.
          </p>
        )}
        {!!error && <ErrorState error={error} />}
        <label className="block text-sm">Username
          <input className={input} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required autoFocus />
        </label>
        <label className="block text-sm">Password
          <input className={input} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </label>
        <Button type="submit" disabled={busy} className="w-full justify-center">{busy ? "Signing in…" : "Sign in"}</Button>
      </form>
    </div>
  );
}
