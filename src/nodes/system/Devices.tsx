import { useDevices, type DevicesResponse, type PciDeviceInfo, type UsbDeviceInfo } from "@/api/hooks";
import { Card, Empty, ErrorState } from "@/components/ui";
import { isAgentTooOld } from "./NodeSystem";

/** A vendor and product in words. The strings come from the devices themselves; the node has already cleaned them. */
export function usbTitle(d: UsbDeviceInfo): string {
  const name = [d.manufacturer, d.product].filter(Boolean).join(" ");
  if (name) return name;
  return d.vendor_id || d.product_id ? `${d.vendor_id ?? "????"}:${d.product_id ?? "????"}` : "unnamed device";
}

export function pciTitle(d: PciDeviceInfo): string {
  const name = [d.vendor_name, d.device_name].filter(Boolean).join(" ");
  if (name) return name;
  return d.vendor_id || d.device_id ? `${d.vendor_id ?? "????"}:${d.device_id ?? "????"}` : "unnamed device";
}

export function DevicesView({ data }: { data: DevicesResponse }) {
  const usb = data.usb ?? [];
  const pci = data.pci ?? [];
  return (
    <div className="space-y-4">
      {(data.warnings ?? []).map((w) => <p key={w} className="text-sm text-amber-300">{w}</p>)}
      <Card title="USB devices">
        {!data.usb_known ? <Empty>This node's USB devices could not be read.</Empty> : usb.length === 0 ? <Empty>No USB devices are plugged in.</Empty> : (
          <ul>
            {usb.map((d, i) => (
              <li key={`${d.path ?? i}`} className="flex flex-wrap items-center gap-2 border-b border-slate-800 py-1 text-sm last:border-0">
                <span className="text-slate-100">{usbTitle(d)}</span>
                {d.vendor_id && <span className="font-mono text-xs text-slate-400">{d.vendor_id}:{d.product_id}</span>}
                {d.path && <span className="font-mono text-xs text-slate-500">port {d.path}</span>}
                {d.speed && <span className="text-xs text-slate-400">{d.speed} Mb/s</span>}
                {d.device_class && <span className="text-xs text-slate-400">{d.device_class}</span>}
                {d.driver && <span className="text-xs text-indigo-300">{`driver ${d.driver}`}</span>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card title="PCI devices">
        {!data.pci_known ? <Empty>This node's PCI devices could not be read.</Empty> : pci.length === 0 ? <Empty>This node has no PCI devices.</Empty> : (
          <ul>
            {pci.map((d, i) => (
              <li key={`${d.address ?? i}`} className="flex flex-wrap items-center gap-2 border-b border-slate-800 py-1 text-sm last:border-0">
                <span className="font-mono text-xs text-slate-500">{d.address}</span>
                <span className="text-slate-100">{pciTitle(d)}</span>
                {d.class_name && <span className="text-xs text-slate-400">{d.class_name}</span>}
                {d.driver ? <span className="text-xs text-indigo-300">{`driver ${d.driver}`}</span> : <span className="text-xs text-slate-500">no driver</span>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      {data.truncated && <p className="text-xs text-slate-500">One of the lists was cut short.</p>}
    </div>
  );
}

export function DevicesCard({ nodeId }: { nodeId: number }) {
  const q = useDevices(nodeId);
  if (q.isLoading) return <Card title="Devices"><Empty>Reading the devices…</Empty></Card>;
  if (isAgentTooOld(q.error)) return null;
  if (q.error || !q.data) return <Card title="Devices"><ErrorState error={q.error ?? new Error("No answer")} /></Card>;
  return <DevicesView data={q.data} />;
}
