import { useState } from "react";
import { useApplySystemChange, useFirmware, usePlanSystemChange, type FirmwareResponse, type SystemChangeRequest } from "@/api/hooks";
import { Button, Card, Empty, ErrorState } from "@/components/ui";
import { AgentTooOld, ChangeOutcome, ChangePlan, PlanError, isAgentTooOld } from "./NodeSystem";

const PLATFORMS: Record<string, string> = { "raspberry-pi": "Raspberry Pi", "x86-uefi": "x86 with UEFI", "x86-bios": "x86 with legacy BIOS" };

export const platformText = (p?: string) => (p && PLATFORMS[p]) || "unrecognised platform";

function BoardCard({ data }: { data: FirmwareResponse }) {
  const bios = [data.bios_vendor, data.bios_version, data.bios_date].filter(Boolean).join(" · ");
  return (
    <Card title="Board">
      <p className="text-sm text-slate-200">{[platformText(data.platform), data.model].filter(Boolean).join(" · ")}</p>
      {data.vendor && <p className="text-sm text-slate-400">{data.vendor}</p>}
      {bios && <p className="text-sm text-slate-300">{`BIOS: ${bios}`}</p>}
      {data.platform?.startsWith("x86") && <p className="text-xs text-slate-400">{data.efi ? "Booted with UEFI." : "Booted with legacy BIOS."}</p>}
      {data.throttle_known && (
        <p className={`mt-1 text-sm ${data.under_voltage_now ? "text-red-300" : data.under_voltage_seen ? "text-amber-300" : "text-slate-400"}`}>
          {data.under_voltage_now ? "The power supply is under-voltage right now." : data.under_voltage_seen ? "Under-voltage has happened since boot." : "No under-voltage seen since boot."}
        </p>
      )}
    </Card>
  );
}

// "Up to date" is said only when the node gave both versions and said no update exists.
export function bootloaderVerdict(pi: { update_available?: boolean; current?: string; latest?: string }) {
  if (pi.update_available) return "A newer bootloader is available.";
  if (!pi.current || !pi.latest) return "Could not tell whether a newer bootloader exists.";
  return "The bootloader is up to date.";
}

/** What to send to choose the bootloader's release channel. The warning is acknowledged only when the person ticked it. */
export function channelRequest(channel: "default" | "latest", ackRisk = false): SystemChangeRequest {
  return { kind: "firmware", firmware_action: "set_channel", firmware_channel: channel, ack_risk: ackRisk || undefined };
}

/** The channel the page can switch to from the one the node reports, or null when it reports something else. */
export function otherChannel(release?: string): "default" | "latest" | null {
  if (release === "default") return "latest";
  if (release === "latest") return "default";
  return null;
}

/** A button for the other channel, its review, and the tick when the plan asks for one. */
function ChannelChange({ nodeId, release }: { nodeId: number; release?: string }) {
  const plan = usePlanSystemChange(nodeId);
  const apply = useApplySystemChange(nodeId);
  const [req, setReq] = useState<SystemChangeRequest | null>(null);
  const [ack, setAck] = useState(false);
  const other = otherChannel(release);
  if (!other) return <p className="text-xs text-slate-500">{`The release channel is "${release || "unknown"}", which is not switched from here.`}</p>;
  const busy = plan.isPending || apply.isPending;
  const start = () => { const r = channelRequest(other); setReq(r); setAck(false); apply.reset(); plan.mutate(r); };
  const tick = (on: boolean) => {
    setAck(on);
    const r = channelRequest(other, on);
    setReq(r);
    plan.mutate(r);
  };
  const needsTick = !!plan.data?.needs_ack;
  return (
    <div className="mt-2">
      <Button variant="outline" disabled={busy} onClick={start}>{`Use the ${other} channel`}</Button>
      {plan.error && <PlanError error={plan.error} />}
      {plan.data && (
        <>
          <ChangePlan plan={plan.data} busy={apply.isPending} blocked={needsTick && !ack} onApply={() => { if (req) apply.mutate(req); }} />
          {needsTick && !plan.data.refused && (
            <label className="mt-2 flex items-start gap-2 text-sm text-slate-300">
              <input type="checkbox" checked={ack} disabled={busy} onChange={(e) => tick(e.target.checked)} />
              <span>I read the warning above: this node may stage a newer, less tested bootloader by itself and flash it at a restart nobody chose, and a bad flash can leave a board that does not start.</span>
            </label>
          )}
        </>
      )}
      <ChangeOutcome result={apply.data} error={apply.error} />
    </div>
  );
}

function PiCard({ data, nodeId }: { data: FirmwareResponse; nodeId?: number }) {
  const pi = data.pi;
  if (data.platform !== "raspberry-pi" || !pi) return null;
  return (
    <Card title="Bootloader (EEPROM)">
      {!pi.installed ? <Empty>The bootloader tool (rpi-eeprom) is not installed on this node.</Empty> : !pi.known ? <Empty>{pi.detail || "The bootloader's state could not be read."}</Empty> : (
        <div className="space-y-1 text-sm text-slate-200">
          <p>{`Installed: ${pi.current || "unknown"}`}</p>
          <p>{`Newest in the ${pi.release || "default"} channel: ${pi.latest || "unknown"}`}</p>
          <p className={pi.update_available ? "text-amber-300" : "text-slate-400"}>{bootloaderVerdict(pi)}</p>
          {pi.frozen && <p className="text-slate-400">The EEPROM is write-protected, so it cannot be updated.</p>}
          {nodeId !== undefined && <ChannelChange nodeId={nodeId} release={pi.release} />}
        </div>
      )}
    </Card>
  );
}

function FwupdCard({ data }: { data: FirmwareResponse }) {
  if (data.platform === "raspberry-pi" && !data.fwupd_installed) return null;
  const devices = data.devices ?? [];
  return (
    <Card title="Firmware updates (fwupd)">
      {!data.fwupd_installed ? <Empty>fwupd is not installed on this node.</Empty> : !data.fwupd_known ? <Empty>fwupd could not be read.</Empty> : devices.length === 0 ? <Empty>fwupd lists no devices.</Empty> : (
        <ul>
          {devices.map((d, i) => (
            <li key={d.id ?? i} className="border-b border-slate-800 py-1 text-sm last:border-0">
              <span className="text-slate-100">{d.name || "unnamed device"}</span>
              {d.vendor && <span className="ml-2 text-xs text-slate-400">{d.vendor}</span>}
              <span className="ml-2 font-mono text-xs text-slate-300">{d.version}</span>
              {d.update_version && <span className="ml-2 text-xs text-amber-300">{`update ${d.update_version} available`}</span>}
              {d.update_summary && <p className="text-xs text-slate-400">{d.update_summary}</p>}
            </li>
          ))}
        </ul>
      )}
      {data.fwupd_installed && data.fwupd_known && devices.length > 0 && <p className="mt-1 text-xs text-slate-500">No line under a device means fwupd offers no update for it.</p>}
    </Card>
  );
}

export function FirmwareView({ data, nodeId }: { data: FirmwareResponse; nodeId?: number }) {
  return (
    <div className="space-y-4">
      {(data.warnings ?? []).map((w) => <p key={w} className="text-sm text-amber-300">{w}</p>)}
      <BoardCard data={data} />
      <PiCard data={data} nodeId={nodeId} />
      <FwupdCard data={data} />
      {data.truncated && <p className="text-xs text-slate-500">One of the lists was cut short.</p>}
      <p className="text-xs text-slate-500">Nothing is installed or flashed from here. Only a Raspberry Pi bootloader’s release channel can be changed, above.</p>
    </div>
  );
}

export function FirmwareCard({ nodeId }: { nodeId: number }) {
  const q = useFirmware(nodeId);
  if (q.isLoading) return <Card title="Firmware"><Empty>Reading the firmware…</Empty></Card>;
  if (isAgentTooOld(q.error)) return <AgentTooOld />;
  if (q.error || !q.data) return <Card title="Firmware"><ErrorState error={q.error ?? new Error("No answer")} /></Card>;
  return <FirmwareView data={q.data} nodeId={nodeId} />;
}
