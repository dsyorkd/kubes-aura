import { useDevices, type DevicesResponse, type PciDeviceInfo, type UsbDeviceInfo } from "@/api/hooks";
import { Card, Empty, ErrorState } from "@/components/ui";
import { DataGrid } from "@/components/display";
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
          <DataGrid rows={usb.map((d, i) => ({ ...d, key: `${d.path ?? i}` }))} rowKey={(d) => d.key} empty="No USB device matches." defaultSort="Port"
            searchText={(d) => `${usbTitle(d)} ${d.vendor_id ?? ""}:${d.product_id ?? ""} ${d.path ?? ""} ${d.device_class ?? ""} ${d.driver ?? ""}`}
            filters={[{ label: "Class", pick: (d) => d.device_class || "unknown" }, { label: "Driver", pick: (d) => d.driver || "none" }]}
            columns={[
              { header: "Device", sort: (d) => usbTitle(d), cell: (d) => usbTitle(d) },
              { header: "Id", mono: true, sort: (d) => `${d.vendor_id ?? ""}:${d.product_id ?? ""}`, cell: (d) => (d.vendor_id ? `${d.vendor_id}:${d.product_id}` : "–") },
              { header: "Port", mono: true, sort: (d) => d.path ?? "", cell: (d) => d.path || "–" },
              { header: "Speed", sort: (d) => Number(d.speed) || 0, cell: (d) => (d.speed ? `${d.speed} Mb/s` : "–") },
              { header: "Class", sort: (d) => d.device_class ?? "", cell: (d) => d.device_class || "–" },
              { header: "Driver", sort: (d) => d.driver ?? "", cell: (d) => (d.driver ? `driver ${d.driver}` : "–") },
            ]} />
        )}
      </Card>
      <Card title="PCI devices">
        {!data.pci_known ? <Empty>This node's PCI devices could not be read.</Empty> : pci.length === 0 ? <Empty>This node has no PCI devices.</Empty> : (
          <DataGrid rows={pci.map((d, i) => ({ ...d, key: `${d.address ?? i}` }))} rowKey={(d) => d.key} empty="No PCI device matches." defaultSort="Address"
            searchText={(d) => `${d.address ?? ""} ${pciTitle(d)} ${d.class_name ?? ""} ${d.driver ?? ""}`}
            filters={[{ label: "Class", pick: (d) => d.class_name || "unknown" }, { label: "Driver", pick: (d) => d.driver || "none" }]}
            columns={[
              { header: "Address", mono: true, sort: (d) => d.address ?? "", cell: (d) => d.address || "–" },
              { header: "Device", sort: (d) => pciTitle(d), cell: (d) => pciTitle(d) },
              { header: "Class", sort: (d) => d.class_name ?? "", cell: (d) => d.class_name || "–" },
              { header: "Driver", sort: (d) => d.driver ?? "", cell: (d) => (d.driver ? `driver ${d.driver}` : "no driver") },
            ]} />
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
