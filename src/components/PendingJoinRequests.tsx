import { useEffect, useState } from "react";
import { ShieldAlert } from "lucide-react";
import { useDecideJoinRequest, useJoinRequests } from "@/api/hooks";
import { useAuth } from "@/auth/AuthContext";
import { addressDiffers, replacementNotice, timeLeft } from "@/nodes/joinRequests";
import { Button, Card, ErrorState, fmtBytes } from "./ui";

/** Nodes that ran `pi join --request` and are waiting for an admin. Shows nothing when nobody is waiting. */
export default function PendingJoinRequests({ initialNotice = "" }: { initialNotice?: string }) {
  const { can } = useAuth();
  const admin = can("admin");
  const q = useJoinRequests(admin);
  const decide = useDecideJoinRequest();
  const [now, setNow] = useState(() => Date.now());
  const [confirmed, setConfirmed] = useState<Record<number, boolean>>({});
  // What the controller said about the last approval. Kept here, not read from the
  // mutation, so it stays on screen after the approved request has left the list.
  const [notice, setNotice] = useState(initialNotice);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const requests = q.data?.requests ?? [];
  if (!admin) return null;
  const noticeNote = notice && (
    <p role="status" className="mb-3 flex items-start justify-between gap-3 rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
      <span>{notice}</span>
      <button type="button" className="shrink-0 underline" onClick={() => setNotice("")}>Dismiss</button>
    </p>
  );
  if (requests.length === 0) return noticeNote ? <div>{noticeNote}</div> : null;

  return (
    <Card title={`Nodes asking to join (${requests.length})`}>
      <p className="mb-3 text-sm text-slate-600 dark:text-slate-400">
        Approve a request only if its code matches the one on that node's screen. Anyone on your network can ask.
      </p>
      {decide.error && <ErrorState error={decide.error} />}
      {noticeNote}
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {requests.map((r) => {
          const notice = replacementNotice(r);
          const needsConfirm = !!notice && !notice.blocked;
          const approveDisabled = decide.isPending || !!notice?.blocked || (needsConfirm && !confirmed[r.id]);
          return (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-baseline gap-3">
                <span className="font-medium">{r.name}</span>
                <span aria-label="Code to match" className="rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-lg font-semibold tracking-widest text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">{r.code}</span>
              </div>
              <div className="text-xs text-slate-500">
                <span className="font-mono">{r.remote_addr}</span> · MAC <span className="font-mono">{r.mac_address || "unknown"}</span> · {r.model || "unknown model"} · {r.architecture || "?"} · {r.memory ? fmtBytes(r.memory) : "memory unknown"} · expires in {timeLeft(r.expires_at, now)}
              </div>
              {addressDiffers(r) && (
                <div role="note" className="flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400">
                  <ShieldAlert size={14} aria-hidden /> It says its address is <span className="font-mono">{r.ip_address}</span> but it connected from <span className="font-mono">{r.remote_addr}</span>. Normal behind NAT; otherwise be careful.
                </div>
              )}
              {notice && (
                <div role="alert" className="space-y-1 rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
                  <div className="flex items-start gap-1"><ShieldAlert size={14} aria-hidden className="mt-0.5 shrink-0" /> <span>{notice.text}</span></div>
                  {needsConfirm && (
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 py-1">
                      <input type="checkbox" className="h-5 w-5 shrink-0" checked={!!confirmed[r.id]} onChange={(e) => setConfirmed({ ...confirmed, [r.id]: e.target.checked })} />
                      {r.replaces_node?.by_name ? <>Move the node "{r.replaces_node?.name}" to this MAC address</> : <>Replace the node "{r.replaces_node?.name}" with this machine</>}
                    </label>
                  )}
                </div>
              )}
            </div>
            <div className="flex gap-2">
              <Button disabled={approveDisabled} onClick={() => decide.mutate({ id: r.id, decision: "approve", replace: needsConfirm }, { onSuccess: (res) => { if (res?.warning) setNotice(res.warning); } })}>{needsConfirm ? "Replace node" : "Approve"}</Button>
              <Button variant="outline" disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, decision: "deny" })}>Deny</Button>
            </div>
          </li>
          );
        })}
      </ul>
    </Card>
  );
}
