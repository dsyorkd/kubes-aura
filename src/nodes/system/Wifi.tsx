import { useState } from "react";
import { useApplySystemChange, usePlanSystemChange, useWifi, type SystemChangeRequest, type WifiNetwork, type WifiView as WifiData } from "@/api/hooks";
import { Button, Card, Empty, ErrorState } from "@/components/ui";
import { ChangeOutcome, ChangePlan, PlanError, isAgentTooOld } from "./NodeSystem";

/** What to send to join a network. The passphrase is only sent for a network that uses one. */
export function wifiConnectRequest(f: { device: string; ssid: string; passphrase: string; security: string; hidden: boolean; allowPath: boolean }): SystemChangeRequest | null {
  const ssid = f.ssid.trim();
  if (!f.device || !ssid) return null;
  const open = f.security === "open";
  if (!open && !f.passphrase) return null;
  const r: SystemChangeRequest = { kind: "wifi", wifi_action: "connect", interface: f.device, wifi_ssid: ssid, wifi_security: open ? "open" : (f.security as "wpa-psk" | "sae"), wifi_hidden: f.hidden || undefined, allow_path: f.allowPath || undefined };
  if (!open) r.wifi_passphrase = f.passphrase;
  return r;
}

/** What to send to use a network the node already has saved. No passphrase is involved. */
export function wifiUseSavedRequest(device: string, uuid: string, allowPath: boolean): SystemChangeRequest | null {
  if (!device || !uuid) return null;
  return { kind: "wifi", wifi_action: "use_saved", interface: device, wifi_profile: uuid, allow_path: allowPath || undefined };
}

/** The security a scanned network asks for, as the form offers it. */
export function securityFor(n: Pick<WifiNetwork, "security">): "open" | "wpa-psk" | "sae" {
  const s = (n.security ?? "").toUpperCase();
  if (!s || s === "--") return "open";
  if (s.includes("WPA3") && !s.includes("WPA2")) return "sae";
  return "wpa-psk";
}

/** Signal as the node reports it, in words. A missing value is not a strong signal. */
export function signalText(n: Pick<WifiNetwork, "signal">): string {
  const s = n.signal ?? 0;
  return s >= 70 ? "strong" : s >= 40 ? "fair" : s > 0 ? "weak" : "none";
}

/** Joining a network can move the node to another address; say so before it is done through that network. */
export const WIFI_PATH_NOTE = "If this page reaches the node through its current network, joining another one can cut that off. The node switches back by itself within two minutes if it cannot be reached afterwards.";

export function WifiView({ nodeId, data }: { nodeId: number; data: WifiData }) {
  const plan = usePlanSystemChange(nodeId);
  const apply = useApplySystemChange(nodeId);
  const [req, setReq] = useState<SystemChangeRequest | null>(null);
  const devices = data.devices ?? [];
  const [device, setDevice] = useState(devices[0]?.name ?? "");
  const [ssid, setSsid] = useState("");
  const [pass, setPass] = useState("");
  const [security, setSecurity] = useState("wpa-psk");
  const [hidden, setHidden] = useState(false);
  const [allowPath, setAllowPath] = useState(false);
  const start = (r: SystemChangeRequest | null) => {
    if (!r) return;
    setReq(r); apply.reset(); plan.mutate(r);
    setAllowPath(false); // the tick was used for this request only
  };
  // The passphrase is not kept after it was sent: the field is emptied now, and the request object (which the plan and the
  // mutation also hold) loses it as soon as the node has answered. A second Apply needs a new Review.
  const send = (r: SystemChangeRequest) => {
    setPass("");
    apply.mutate(r, { onSettled: () => { delete r.wifi_passphrase; setReq(null); plan.reset(); } });
  };
  const field = "rounded border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-slate-100";
  if (!data.supported) return <Card title="Wi-Fi"><Empty>{data.unsupported || "This node has no Wi-Fi settings Pi Controller can change."}</Empty></Card>;
  return (
    <div className="space-y-4">
      <Card title="Wi-Fi">
        {(data.warnings ?? []).map((w) => <p key={w} className="text-sm text-amber-300">{w}</p>)}
        {!data.radio_enabled && <p className="text-sm text-amber-300">The Wi-Fi radio is switched off.</p>}
        <ul className="mt-1 text-sm">
          {devices.map((d) => <li key={d.name} className="py-1"><span className="font-mono text-slate-100">{d.name}</span> <span className="text-slate-400">{d.state || "unknown"}{d.ssid ? ` on ${d.ssid}` : ""}</span></li>)}
        </ul>
        {devices.length === 0 && <Empty>This node has no Wi-Fi device.</Empty>}
        <label className="mt-2 flex items-center gap-2 text-sm text-amber-300">
          <input type="checkbox" checked={allowPath} onChange={(e) => setAllowPath(e.target.checked)} /> I am using this page through the node's Wi-Fi and accept that it may cut me off
        </label>
        <p className="text-xs text-slate-500">{WIFI_PATH_NOTE}</p>
        {plan.error && <PlanError error={plan.error} />}
        {plan.data && <ChangePlan plan={plan.data} busy={apply.isPending} onApply={() => { if (req) send(req); }} />}
        <ChangeOutcome result={apply.data} error={apply.error} />
      </Card>
      <Card title="Saved networks">
        {(data.profiles?.length ?? 0) === 0 ? <Empty>No saved Wi-Fi networks.</Empty> : (
          <ul>{data.profiles!.map((p) => (
            <li key={p.uuid} className="flex flex-wrap items-center gap-2 border-b border-slate-800 py-2 text-sm last:border-0">
              <span className="text-slate-100">{p.ssid || p.name}</span>
              <span className="text-slate-400">{p.security || "open"}{p.active ? " · connected" : ""}{p.ours ? " · made here" : ""}</span>
              {!p.active && devices.length > 0 && <Button variant="outline" disabled={plan.isPending || apply.isPending} onClick={() => start(wifiUseSavedRequest(device || devices[0].name, p.uuid, allowPath))}>Use this network</Button>}
            </li>
          ))}</ul>
        )}
      </Card>
      <Card title="Join a network">
        <div className="flex flex-wrap items-center gap-2">
          {devices.length > 1 && <select aria-label="Wi-Fi device" value={device} onChange={(e) => setDevice(e.target.value)} className={field}>{devices.map((d) => <option key={d.name} value={d.name}>{d.name}</option>)}</select>}
          <input aria-label="Network name" value={ssid} onChange={(e) => { setSsid(e.target.value); setAllowPath(false); }} placeholder="network name" className={`w-48 ${field}`} list="wifi-in-range" />
          <datalist id="wifi-in-range">{(data.networks ?? []).map((n) => <option key={n.ssid} value={n.ssid} />)}</datalist>
          <select aria-label="Security" value={security} onChange={(e) => setSecurity(e.target.value)} className={field}>
            <option value="wpa-psk">WPA2 or WPA3 with a passphrase</option><option value="sae">WPA3 only</option><option value="open">open (no passphrase)</option>
          </select>
          {security !== "open" && <input aria-label="Passphrase" type="password" autoComplete="off" value={pass} onChange={(e) => setPass(e.target.value)} placeholder="passphrase" className={`w-44 ${field}`} />}
          <label className="flex items-center gap-1 text-sm text-slate-300"><input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} /> hidden network</label>
          <Button disabled={plan.isPending || apply.isPending || !wifiConnectRequest({ device: device || devices[0]?.name || "", ssid, passphrase: pass, security, hidden, allowPath })}
            onClick={() => start(wifiConnectRequest({ device: device || devices[0]?.name || "", ssid, passphrase: pass, security, hidden, allowPath }))}>Review</Button>
        </div>
        <p className="mt-2 text-xs text-slate-500">The passphrase is sent to the node once, kept there in a file only the system can read, and is never shown again.</p>
      </Card>
      <Card title="In range">
        {(data.networks?.length ?? 0) === 0 ? <Empty>No networks were found.</Empty> : (
          <ul>{data.networks!.map((n) => (
            <li key={`${n.ssid}-${n.channel}`} className="flex flex-wrap items-center gap-2 border-b border-slate-800 py-1 text-sm last:border-0">
              <span className="text-slate-100">{n.ssid || "(hidden)"}</span>
              <span className="text-slate-400">{signalText(n)} · {n.security || "open"}{n.in_use ? " · in use" : ""}{n.saved ? " · saved" : ""}</span>
              {n.ssid && !n.in_use && <Button variant="outline" onClick={() => { setSsid(n.ssid); setSecurity(securityFor(n)); }}>Choose</Button>}
            </li>
          ))}</ul>
        )}
        {data.networks_truncated && <p className="mt-2 text-xs text-slate-500">The list was cut short.</p>}
      </Card>
    </div>
  );
}

export function WifiCard({ nodeId }: { nodeId: number }) {
  const q = useWifi(nodeId);
  if (q.isLoading) return <Card title="Wi-Fi"><Empty>Reading the Wi-Fi settings…</Empty></Card>;
  if (isAgentTooOld(q.error)) return null; // the other cards on this page already say the agent is old
  if (q.error || !q.data) return <Card title="Wi-Fi"><ErrorState error={q.error ?? new Error("No answer")} /></Card>;
  if (!q.data.supported && /no Wi-Fi/i.test(q.data.unsupported ?? "")) return null;
  return <WifiView nodeId={nodeId} data={q.data} />;
}
