import clsx from "clsx";
import type { CSSProperties } from "react";

export interface Slot {
  /** Node name; undefined draws an empty, dashed slot. */
  label?: string;
  sub?: string;
  /** Node status, used to colour the box. */
  status?: string;
}

const STATUS_STROKE: Record<string, string> = {
  ready: "stroke-green-500", provisioning: "stroke-blue-500", failed: "stroke-red-500", not_ready: "stroke-amber-500",
};

/**
 * Sizing for a diagram of natural width `w`: never blown up far past its drawn
 * size, and never squeezed so small the text is unreadable on a phone (the
 * wrapper scrolls sideways instead).
 */
export function diagramStyle(w: number, minReadable = 440): CSSProperties {
  return { width: "100%", maxWidth: Math.round(w * 1.25), minWidth: Math.min(w, minReadable) };
}

export function Box({ x, y, w, h, role, slot }: { x: number; y: number; w: number; h: number; role: string; slot: Slot }) {
  const empty = slot.label === undefined;
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={8}
        className={clsx("fill-white dark:fill-slate-900", empty ? "stroke-slate-300 dark:stroke-slate-600" : (slot.status && STATUS_STROKE[slot.status]) || "stroke-indigo-400")}
        strokeWidth={2} strokeDasharray={empty ? "5 4" : undefined} />
      <text x={x + w / 2} y={y + 20} textAnchor="middle" className="fill-slate-500 text-[10px] uppercase tracking-wide">{role}</text>
      <text x={x + w / 2} y={y + 42} textAnchor="middle" className={clsx("text-[13px] font-semibold", empty ? "fill-slate-400" : "fill-slate-900 dark:fill-slate-100")}>
        {empty ? "pick a Pi" : slot.label}
      </text>
      {slot.sub && <text x={x + w / 2} y={y + 58} textAnchor="middle" className="fill-slate-500 text-[10px]">{slot.sub}</text>}
    </g>
  );
}

/**
 * A small diagram of a cluster: the control plane on top, workers below,
 * joined by a line. It labels what each Pi does so a layout can be understood
 * at a glance.
 */
export default function Topology({ controlPlane, extraServers = [], workers, alsoRunsApps }: {
  controlPlane: Slot; extraServers?: Slot[]; workers: Slot[]; alsoRunsApps?: boolean;
}) {
  const bw = 112, bh = 66, gap = 16;
  const servers = [controlPlane, ...extraServers];
  const n = Math.max(workers.length, servers.length, 1);
  const width = n * bw + (n - 1) * gap + 24;
  const height = workers.length ? 2 * bh + 70 : bh + 30;
  const cx = width / 2;
  const rowX = (count: number) => (width - (count * bw + (count - 1) * gap)) / 2;
  const startX = rowX(workers.length || 1);
  const serverX = rowX(servers.length);
  const busY = bh + 30;
  const line = "stroke-slate-300 dark:stroke-slate-600";
  const role = (i: number) => (extraServers.length ? "control plane" : alsoRunsApps && workers.length === 0 ? "control plane + apps" : "control plane") + (extraServers.length && i === 0 ? " (first)" : "");

  const summary = `Cluster with ${servers.length} control plane ${servers.length === 1 ? "server" : "servers"} and ${workers.length} ${workers.length === 1 ? "worker" : "workers"}`;
  return (
    <div className="overflow-x-auto"><svg viewBox={`0 0 ${width} ${height}`} style={diagramStyle(width)} role="img" aria-label={summary} className="mx-auto block">
      {servers.map((s, i) => <Box key={i} x={serverX + i * (bw + gap)} y={8} w={bw} h={bh} role={role(i)} slot={s} />)}
      {extraServers.length > 0 && (
        <line x1={serverX + bw / 2} y1={4} x2={serverX + (servers.length - 1) * (bw + gap) + bw / 2} y2={4} className={line} strokeWidth={2} strokeDasharray="4 3" />
      )}
      {workers.length > 0 && (
        <>
          <line x1={cx} y1={8 + bh} x2={cx} y2={busY} className={line} strokeWidth={2} />
          <line x1={startX + bw / 2} y1={busY} x2={startX + (workers.length - 1) * (bw + gap) + bw / 2} y2={busY} className={line} strokeWidth={2} />
          {workers.map((w, i) => {
            const x = startX + i * (bw + gap);
            return (
              <g key={i}>
                <line x1={x + bw / 2} y1={busY} x2={x + bw / 2} y2={busY + 16} className={line} strokeWidth={2} />
                <Box x={x} y={busY + 16} w={bw} h={bh} role="worker" slot={w} />
              </g>
            );
          })}
        </>
      )}
    </svg></div>
  );
}
