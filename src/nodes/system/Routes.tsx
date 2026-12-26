import { useState } from "react";
import { useApplySystemChange, useNodeNetwork, usePlanSystemChange, type NodeNetwork, type NodeRoute, type SystemChangeRequest } from "@/api/hooks";
import { Button, Card } from "@/components/ui";
import { ChangeOutcome, ChangePlan, PlanError } from "./NodeSystem";

const MIN_MTU = 68, MAX_MTU = 65535, MAX_METRIC = 4294967295;

/** A whole number typed in a box, or null when empty, undefined when it is not a usable number. */
function whole(text: string, min: number, max: number): number | null | undefined {
  const t = text.trim();
  if (t === "") return null;
  if (!/^[0-9]{1,10}$/.test(t)) return undefined;
  const n = Number(t);
  return n >= min && n <= max ? n : undefined;
}

/** The request to set an interface's MTU, or null while the interface or the number is missing or unusable. */
export function mtuRequest(dev: string, mtu: string, ackRisk = false): SystemChangeRequest | null {
  const n = whole(mtu, MIN_MTU, MAX_MTU);
  if (!dev || n === null || n === undefined) return null;
  return { kind: "route", route_action: "mtu_set", route_dev: dev, route_mtu: n, ack_risk: ackRisk || undefined };
}

/** The request to add a route through a gateway, or null while a field is missing or the metric is not a number. */
export function routeAddRequest(dest: string, via: string, dev: string, metric: string, ackRisk = false): SystemChangeRequest | null {
  const m = whole(metric, 0, MAX_METRIC);
  if (!dest.trim() || !via.trim() || !dev || m === undefined) return null;
  return { kind: "route", route_action: "route_add", route_dest: dest.trim(), route_via: via.trim(), route_dev: dev, route_metric: m ?? undefined, ack_risk: ackRisk || undefined };
}

/** The request to remove one listed route. The metric is always sent so only that route can match. */
export function routeDelRequest(r: NodeRoute, ackRisk = false): SystemChangeRequest | null {
  if (!r.dest || !r.interface) return null;
  return { kind: "route", route_action: "route_del", route_dest: r.dest, route_dev: r.interface, route_via: r.gateway || undefined, route_metric: r.metric ?? 0, ack_risk: ackRisk || undefined };
}

/** Interfaces a route or MTU can be set on: everything but the loopback. */
export const settableInterfaces = (n: NodeNetwork) => (n.interfaces ?? []).filter((i) => i.name !== "lo");

/** A route's line in the table. A route with no gateway sits on the link itself. */
export const routeText = (r: NodeRoute) => `${r.dest} ${r.gateway ? `via ${r.gateway}` : "on the link"} dev ${r.interface ?? "?"}${r.metric ? ` metric ${r.metric}` : ""}`;

const input = "rounded border border-slate-700 bg-slate-900 px-2 py-1";

/**
 * Set an interface's MTU and add or remove static routes. Both last until the node restarts, and the node
 * puts them back by itself unless it can still be reached afterwards.
 */
export function RoutesCard({ nodeId }: { nodeId: number }) {
  const q = useNodeNetwork(nodeId);
  const plan = usePlanSystemChange(nodeId);
  const apply = useApplySystemChange(nodeId);
  const [dev, setDev] = useState("");
  const [mtu, setMtu] = useState("");
  const [dest, setDest] = useState("");
  const [via, setVia] = useState("");
  const [metric, setMetric] = useState("");
  const [ack, setAck] = useState(false);
  const [req, setReq] = useState<SystemChangeRequest | null>(null);
  const busy = plan.isPending || apply.isPending;
  if (q.isLoading) return <Card title="MTU and routes"><p className="text-sm text-slate-400">Reading the node's network…</p></Card>;
  if (q.error || !q.data) return <Card title="MTU and routes"><p className="text-sm text-slate-400">The node's network could not be read.</p></Card>;
  const net = q.data;
  const ifaces = settableInterfaces(net);
  const chosen = dev || ifaces[0]?.name || "";
  const review = (build: (ackRisk: boolean) => SystemChangeRequest | null) => {
    const r = build(false);
    if (!r) return;
    setReq(r); setAck(false); apply.reset(); plan.mutate(r);
  };
  const tick = (on: boolean, build: (ackRisk: boolean) => SystemChangeRequest | null) => {
    setAck(on);
    const r = build(on);
    if (!r) return;
    setReq(r);
    plan.mutate(r);
  };
  const needsTick = !!plan.data?.needs_ack;
  const rebuild = (ackRisk: boolean): SystemChangeRequest | null => (req ? { ...req, ack_risk: ackRisk || undefined } : null);
  const routes = net.routes ?? [];
  return (
    <Card title="MTU and routes">
      <p className="text-sm text-slate-300">Changes made here last until the node restarts. The node puts a change back by itself if it can no longer be reached.</p>
      <div className="mt-3 flex flex-wrap items-end gap-3 text-sm text-slate-300">
        <label className="flex flex-col gap-1">Interface
          <select className={input} value={chosen} disabled={busy} onChange={(e) => setDev(e.target.value)}>
            {ifaces.map((i) => <option key={i.name} value={i.name}>{`${i.name} (MTU ${i.mtu ?? "?"})`}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1">New MTU
          <input className={`${input} w-28`} inputMode="numeric" value={mtu} disabled={busy} onChange={(e) => setMtu(e.target.value)} placeholder="1500" />
        </label>
        <Button variant="outline" disabled={busy || !mtuRequest(chosen, mtu)} onClick={() => review((a) => mtuRequest(chosen, mtu, a))}>Review MTU</Button>
      </div>
      <h3 className="mt-5 text-sm font-medium text-slate-200">Routes</h3>
      {routes.length === 0 ? <p className="mt-1 text-sm text-slate-400">No routes listed.</p> : (
        <ul className="mt-1 space-y-1 text-sm text-slate-300">
          {routes.map((r) => (
            <li key={`${r.dest}|${r.gateway}|${r.interface}|${r.metric}`} className="flex flex-wrap items-center gap-2">
              <code className="break-all">{routeText(r)}</code>
              {!!r.gateway && r.dest !== "0.0.0.0/0" && <Button variant="outline" disabled={busy} onClick={() => review((a) => routeDelRequest(r, a))}>Remove</Button>}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap items-end gap-3 text-sm text-slate-300">
        <label className="flex flex-col gap-1">Network
          <input className={`${input} w-44`} value={dest} disabled={busy} onChange={(e) => setDest(e.target.value)} placeholder="10.20.0.0/16" />
        </label>
        <label className="flex flex-col gap-1">Through gateway
          <input className={`${input} w-40`} value={via} disabled={busy} onChange={(e) => setVia(e.target.value)} placeholder="192.168.4.1" />
        </label>
        <label className="flex flex-col gap-1">Metric
          <input className={`${input} w-24`} inputMode="numeric" value={metric} disabled={busy} onChange={(e) => setMetric(e.target.value)} placeholder="optional" />
        </label>
        <Button variant="outline" disabled={busy || !routeAddRequest(dest, via, chosen, metric)} onClick={() => review((a) => routeAddRequest(dest, via, chosen, metric, a))}>Review route</Button>
      </div>
      <p className="mt-2 text-xs text-slate-500">{`The route is added on the interface chosen above. MTU ${MIN_MTU} to ${MAX_MTU}. The default route cannot be changed from here.`}</p>
      {plan.error && <PlanError error={plan.error} />}
      {plan.data && (
        <>
          <ChangePlan plan={plan.data} busy={apply.isPending} blocked={needsTick && !ack} onApply={() => { const r = rebuild(ack); if (r) apply.mutate(r); }} />
          {needsTick && !plan.data.refused && (
            <label className="mt-2 flex items-start gap-2 text-sm text-slate-300">
              <input type="checkbox" checked={ack} disabled={busy} onChange={(e) => tick(e.target.checked, rebuild)} />
              <span>I read the warning above: this change can cut the node off. It is put back by itself if the node cannot be reached afterwards.</span>
            </label>
          )}
        </>
      )}
      <ChangeOutcome result={apply.data} error={apply.error} />
    </Card>
  );
}
