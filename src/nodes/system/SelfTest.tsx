import { useEffect, useState } from "react";
import { useApplySystemChange, useDiskHealth, usePlanSystemChange, useRefreshDiskHealth, type DiskHealthRow, type SystemChangeRequest } from "@/api/hooks";
import { Button, Card } from "@/components/ui";
import { ChangeOutcome, ChangePlan, PlanError } from "./NodeSystem";

type Action = NonNullable<SystemChangeRequest["smart_action"]>;

/** The request to start or stop a disk's own test. */
export const selfTestRequest = (dev: string, action: Action): SystemChangeRequest => ({ kind: "smart", smart_action: action, smart_dev: dev });

/** What a disk says about its own tests, in words. A disk that cannot be tested says so. */
export function selfTestText(d: DiskHealthRow): string {
  if (d.verdict === "asleep") return "asleep; it is not woken to read its tests";
  if (!d.self_test_supported) return "no self-test on this disk";
  if (d.self_test_running) {
    const left = d.self_test_percent_left;
    return left != null && left >= 0 ? `running, ${left}% left` : "running";
  }
  return d.last_self_test ? `last: ${d.last_self_test}` : "none on record";
}

/** Disks that can run a test, with the tests they are running and the last one finished. */
export function SelfTestView({ disks, busy, onChoose }: { disks: DiskHealthRow[]; busy?: boolean; onChoose?: (dev: string, action: Action) => void }) {
  if (disks.length === 0) return <p className="text-sm text-slate-400">No disks to test.</p>;
  return (
    <ul className="space-y-2 text-sm text-slate-300">
      {disks.map((d) => (
        <li key={d.device} className="flex flex-wrap items-center gap-2">
          <span className="font-mono">{d.device}</span>
          <span className={d.last_self_test_failed ? "text-rose-300" : "text-slate-400"}>{selfTestText(d)}</span>
          {onChoose && d.self_test_supported && (d.self_test_running ? (
            <Button variant="outline" disabled={busy} onClick={() => onChoose(d.device, "abort")}>Stop the test</Button>
          ) : (
            <>
              <Button variant="outline" disabled={busy} onClick={() => onChoose(d.device, "start_short")}>Short test</Button>
              <Button variant="outline" disabled={busy} onClick={() => onChoose(d.device, "start_long")}>Long test</Button>
            </>
          ))}
        </li>
      ))}
    </ul>
  );
}

/** Start or stop a disk's own read test (admins only). The test reads only; the disk is slower while it runs. */
export function SelfTestCard({ nodeId }: { nodeId: number }) {
  const q = useDiskHealth(nodeId);
  const refresh = useRefreshDiskHealth(nodeId);
  const plan = usePlanSystemChange(nodeId);
  const apply = useApplySystemChange(nodeId);
  const [req, setReq] = useState<SystemChangeRequest | null>(null);
  const disks = q.data?.disks ?? [];
  const running = disks.some((d) => d.self_test_running);
  // While a test runs, look again once a minute (the node answers a forced read at most that often).
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => refresh.mutate(), 60_000);
    return () => clearInterval(t);
  }, [running, refresh]);
  if (q.isLoading) return <Card title="Disk self-test"><p className="text-sm text-slate-400">Reading the disks…</p></Card>;
  if (q.error || !q.data) return <Card title="Disk self-test"><p className="text-sm text-slate-400">The disks could not be read.</p></Card>;
  const busy = plan.isPending || apply.isPending;
  const choose = (dev: string, action: Action) => { const r = selfTestRequest(dev, action); setReq(r); apply.reset(); plan.mutate(r); };
  return (
    <Card title="Disk self-test">
      <p className="mb-2 text-sm text-slate-300">A self-test is the disk checking itself. It only reads, nothing on the disk changes, and the disk answers more slowly while it runs.</p>
      <SelfTestView disks={disks} busy={busy} onChoose={choose} />
      {plan.error && <PlanError error={plan.error} />}
      {plan.data && <ChangePlan plan={plan.data} busy={apply.isPending} blocked={false} onApply={() => { if (req) apply.mutate(req); }} />}
      <ChangeOutcome result={apply.data} error={apply.error} />
    </Card>
  );
}
