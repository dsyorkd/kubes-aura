import { RefreshCw } from "lucide-react";
import clsx from "clsx";
import { useState } from "react";
import { useApplySystemChange, usePlanSystemChange, useSensors, type SensorReading, type SensorsResponse, type SystemChangeRequest } from "@/api/hooks";
import { Button, Card, DataTable, Empty, ErrorState, StatusBadge } from "@/components/ui";
import { AgentTooOld, ChangeOutcome, ChangePlan, PlanError, isAgentTooOld } from "./NodeSystem";

const unitText: Record<string, string> = { temperature: "°C", fan: "RPM", voltage: "V", current: "A", power: "W" };

/** A reading with its unit, for example "62.5 °C". The node's own unit is used when it sends one. */
export function readingText(r: SensorReading): string {
  if (r.value === undefined) return "–";
  const v = Number.isInteger(r.value) ? String(r.value) : r.value.toFixed(r.kind === "voltage" || r.kind === "current" ? 3 : 1);
  const u = r.unit || (r.kind ? unitText[r.kind] : "") || "";
  return u === "°C" ? `${v} °C` : u ? `${v} ${u}` : v;
}

/** How a reading stands against the limits the chip itself reports: "ok", "high" or "critical". */
export function readingLevel(r: SensorReading): "ok" | "high" | "critical" {
  if (r.value === undefined) return "ok";
  if (r.critical && r.value >= r.critical) return "critical";
  if (r.high && r.value >= r.high) return "high";
  return "ok";
}

/** The CPU speed in words, or an empty string when the node does not say. */
export function cpuText(c?: SensorsResponse["cpu"]): string {
  if (!c?.known) return "";
  const mhz = (khz?: number) => (khz ? `${Math.round(khz / 1000)} MHz` : "?");
  return `${mhz(c.current_khz)} now (range ${mhz(c.min_khz)} to ${mhz(c.max_khz)})${c.governor ? `, governor ${c.governor}` : ""}`;
}

/** What to send to set the CPU governor. A name the node would refuse anyway is not sent. */
export function governorRequest(governor: string): SystemChangeRequest | null {
  if (!/^[a-z0-9_]{1,32}$/.test(governor)) return null;
  return { kind: "cpu", cpu_action: "set_governor", cpu_governor: governor };
}

/** The governors the page offers: those the node lists, except the one in use and userspace, which needs another program. */
export function governorChoices(c?: SensorsResponse["cpu"]): string[] {
  return (c?.available_governors ?? []).filter((g) => g !== c?.governor && g !== "userspace");
}

/** One button per governor the node lists, with the review of the change below them. */
function GovernorChange({ nodeId, cpu }: { nodeId: number; cpu: NonNullable<SensorsResponse["cpu"]> }) {
  const plan = usePlanSystemChange(nodeId);
  const apply = useApplySystemChange(nodeId);
  const [req, setReq] = useState<SystemChangeRequest | null>(null);
  const choices = governorChoices(cpu);
  const busy = plan.isPending || apply.isPending;
  if (choices.length === 0) return null;
  const start = (g: string) => { const r = governorRequest(g); if (!r) return; setReq(r); apply.reset(); plan.mutate(r); };
  return (
    <div className="mt-2">
      <p className="text-xs text-slate-400">Governor, until the node restarts:</p>
      <div className="mt-1 flex flex-wrap gap-2">
        {choices.map((g) => <Button key={g} variant="outline" disabled={busy} onClick={() => start(g)}>{`Use ${g}`}</Button>)}
      </div>
      {plan.error && <PlanError error={plan.error} />}
      {plan.data && <ChangePlan plan={plan.data} busy={apply.isPending} onApply={() => { if (req) apply.mutate(req); }} />}
      <ChangeOutcome result={apply.data} error={apply.error} />
    </div>
  );
}

export function SensorsView({ data, nodeId }: { data: SensorsResponse; nodeId?: number }) {
  const readings = data.readings ?? [];
  const t = data.throttle;
  const cpu = cpuText(data.cpu);
  return (
    <div className="space-y-4">
      {(data.warnings?.length ?? 0) > 0 && (
        <Card title="Needs attention">
          <ul className="list-disc space-y-1 pl-5 text-sm text-amber-300" role="alert">{data.warnings!.map((w) => <li key={w}>{w}</li>)}</ul>
        </Card>
      )}
      {data.pi && (
        <Card title="Power and heat (firmware)">
          {!t?.known ? <Empty>{t?.detail || "The firmware did not say."}</Empty> : (
            <ul className="space-y-1 text-sm">
              <li><span className="text-slate-400">Right now:</span> {(t.now?.length ?? 0) > 0 ? <span className="text-amber-300">{t.now!.join(", ")}</span> : "nothing wrong"}</li>
              <li><span className="text-slate-400">Since the node started:</span> {(t.since_boot?.length ?? 0) > 0 ? <span className="text-amber-300">{t.since_boot!.join(", ")}</span> : "nothing wrong"}</li>
              {t.raw && <li className="text-xs text-slate-500">Raw value {t.raw}</li>}
            </ul>
          )}
        </Card>
      )}
      <Card title="Sensors">
        {readings.length === 0 ? <Empty>This node reports no temperature, fan or voltage sensors.</Empty> : (
          <DataTable rows={readings} rowKey={(r) => `${r.source}/${r.name}/${r.kind}`} columns={[
            { header: "Sensor", cell: (r) => <span>{r.name || "–"} <span className="text-xs text-slate-500">{r.source}</span></span> },
            { header: "Kind", cell: (r) => r.kind || "–" },
            { header: "Reading", cell: (r) => {
              const lvl = readingLevel(r);
              return <span className={clsx("font-mono", lvl === "critical" && "text-rose-300", lvl === "high" && "text-amber-300")}>{readingText(r)}{lvl !== "ok" ? ` (${lvl})` : ""}</span>;
            } },
            { header: "Limits", cell: (r) => <span className="text-xs text-slate-400">{r.high ? `warns at ${r.high}` : ""}{r.high && r.critical ? ", " : ""}{r.critical ? `critical at ${r.critical}` : !r.high ? "none reported" : ""}</span> },
          ]} />
        )}
        {data.truncated && <p className="mt-2 text-xs text-slate-500">The list was cut short.</p>}
      </Card>
      {cpu && <Card title="Processor speed"><p className="text-sm" data-testid="cpu">{cpu}</p>{nodeId !== undefined && data.cpu && <GovernorChange nodeId={nodeId} cpu={data.cpu} />}</Card>}
      {(data.supplies?.length ?? 0) > 0 && (
        <Card title="Power supplies and batteries">
          <DataTable rows={data.supplies!} rowKey={(s) => s.name ?? ""} columns={[
            { header: "Name", cell: (s) => s.name },
            { header: "Type", cell: (s) => s.type || "–" },
            { header: "State", cell: (s) => s.status || "–" },
            { header: "Charge", cell: (s) => (s.capacity_percent ?? -1) >= 0 ? `${s.capacity_percent}%` : "–" },
            { header: "Plugged in", cell: (s) => s.online_known ? <StatusBadge status={s.online ? "ready" : "degraded"} label={s.online ? "yes" : "no"} /> : <span className="text-slate-400">could not tell</span> },
          ]} />
        </Card>
      )}
    </div>
  );
}

/** Live temperatures, fans, voltages and throttling for a node. Reads only; refresh to read again. */
export function SensorsCard({ nodeId, canChange = false }: { nodeId: number; canChange?: boolean }) {
  const q = useSensors(nodeId);
  if (q.isLoading) return <Card title="Sensors"><Empty>Reading the sensors…</Empty></Card>;
  if (isAgentTooOld(q.error)) return <AgentTooOld />;
  if (q.error || !q.data) return <Card title="Sensors"><ErrorState error={q.error ?? new Error("No answer")} /></Card>;
  return (
    <div className="space-y-4">
      <div><Button variant="outline" disabled={q.isFetching} onClick={() => q.refetch()}><RefreshCw size={14} className={clsx("mr-1 inline", q.isFetching && "animate-spin")} />Read again</Button></div>
      <SensorsView data={q.data} nodeId={canChange ? nodeId : undefined} />
    </div>
  );
}
