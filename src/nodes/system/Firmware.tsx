import { useFirmware, type FirmwareResponse } from "@/api/hooks";
import { Card, Empty, ErrorState } from "@/components/ui";
import { AgentTooOld, isAgentTooOld } from "./NodeSystem";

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

function PiCard({ data }: { data: FirmwareResponse }) {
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

export function FirmwareView({ data }: { data: FirmwareResponse }) {
  return (
    <div className="space-y-4">
      {(data.warnings ?? []).map((w) => <p key={w} className="text-sm text-amber-300">{w}</p>)}
      <BoardCard data={data} />
      <PiCard data={data} />
      <FwupdCard data={data} />
      {data.truncated && <p className="text-xs text-slate-500">One of the lists was cut short.</p>}
      <p className="text-xs text-slate-500">This page only reads. Firmware is not changed from here.</p>
    </div>
  );
}

export function FirmwareCard({ nodeId }: { nodeId: number }) {
  const q = useFirmware(nodeId);
  if (q.isLoading) return <Card title="Firmware"><Empty>Reading the firmware…</Empty></Card>;
  if (isAgentTooOld(q.error)) return <AgentTooOld />;
  if (q.error || !q.data) return <Card title="Firmware"><ErrorState error={q.error ?? new Error("No answer")} /></Card>;
  return <FirmwareView data={q.data} />;
}
