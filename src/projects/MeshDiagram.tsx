import clsx from "clsx";
import { diagramStyle } from "./Topology";
import { needsEgressGateway, type IstioConfig } from "./istio";

type Tone = "ok" | "blocked" | "neutral";
const STROKE: Record<Tone, string> = {
  ok: "stroke-emerald-400", blocked: "stroke-rose-500", neutral: "stroke-cyan-400/60",
};
const FILL: Record<Tone, string> = { ok: "fill-green-500", blocked: "fill-red-500", neutral: "fill-slate-400" };

function Node({ x, y, w = 96, h = 46, title, sub, accent }: { x: number; y: number; w?: number; h?: number; title: string; sub?: string; accent?: boolean }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={8} strokeWidth={2}
        className={clsx("fill-white dark:fill-slate-900", accent ? "stroke-indigo-400" : "stroke-slate-300 dark:stroke-slate-600")} />
      <text x={x + w / 2} y={y + (sub ? 20 : 28)} textAnchor="middle" className="fill-slate-900 text-[12px] font-semibold dark:fill-slate-100">{title}</text>
      {sub && <text x={x + w / 2} y={y + 35} textAnchor="middle" className="fill-slate-500 text-[9px]">{sub}</text>}
    </g>
  );
}

function Arrow({ x1, y1, x2, y2, tone, label }: { x1: number; y1: number; x2: number; y2: number; tone: Tone; label?: string }) {
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len;
  const bx = x2 - ux * 8, by = y2 - uy * 8;
  return (
    <g>
      <line x1={x1} y1={y1} x2={bx} y2={by} strokeWidth={2} className={clsx(STROKE[tone], tone === "ok" && "flow")} strokeDasharray={tone === "blocked" ? "5 4" : undefined} />
      <polygon points={`${x2},${y2} ${bx - uy * 4},${by + ux * 4} ${bx + uy * 4},${by - ux * 4}`} className={FILL[tone]} />
      {label && <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 6} textAnchor="middle" className="fill-slate-500 text-[9px]">{label}</text>}
    </g>
  );
}

/**
 * Traffic through the mesh as the chosen policies shape it: the front door on
 * the left, the app in the middle, and the way out on the right. Green arrows
 * are allowed, dashed red ones are refused.
 */
export default function MeshDiagram({ config }: { config: IstioConfig }) {
  const gw = needsEgressGateway(config);
  const ingressLabel = config.ingress === "open" ? "any request" : config.ingress === "read-only" ? "GET / HEAD" : config.lanCidr;
  const host = config.allowedHosts[0] ?? "example.com";
  const restricted = config.egress !== "allow-any";
  const label = `Traffic through the mesh. Ingress: ${ingressLabel} allowed. Egress: ${restricted ? `only ${config.allowedHosts.join(", ") || "listed hosts"}` : "any host"}${gw ? ", through the egress gateway" : ""}.`;

  return (
    <div className="overflow-x-auto"><svg viewBox="0 0 640 250" style={diagramStyle(640, 520)} role="img" aria-label={label} className="mx-auto block">
      <rect x={118} y={8} width={gw ? 384 : 300} height={234} rx={12} strokeWidth={2} strokeDasharray="6 4"
        className="fill-indigo-50/40 stroke-indigo-300 dark:fill-indigo-950/30 dark:stroke-indigo-800" />
      <text x={130} y={26} className="fill-indigo-600 text-[10px] uppercase tracking-wide dark:fill-indigo-300">service mesh{config.strictMtls ? " · mTLS" : ""}</text>

      <Node x={8} y={50} w={92} title="Visitor" sub={ingressLabel} />
      <Node x={8} y={160} w={92} title={config.ingress === "open" ? "Anyone else" : "Other source"} sub={config.ingress === "open" ? "allowed" : "refused"} />
      <Node x={126} y={105} w={104} title="Ingress gateway" sub="the front door" accent />
      <Node x={260} y={50} w={84} title="web" sub="2 pods + sidecar" />
      <Node x={260} y={160} w={84} title="client" sub="pod + sidecar" />

      <Arrow x1={100} y1={73} x2={126} y2={118} tone="ok" />
      <Arrow x1={100} y1={183} x2={126} y2={142} tone={config.ingress === "open" ? "ok" : "blocked"} />
      <Arrow x1={230} y1={125} x2={260} y2={80} tone="ok" />
      <Arrow x1={302} y1={160} x2={302} y2={118} tone="neutral" />

      {gw ? (
        <>
          <Node x={376} y={160} w={96} title="Egress gateway" sub="the only way out" accent />
          <Arrow x1={344} y1={183} x2={376} y2={183} tone="ok" />
          <Node x={536} y={160} w={96} title={host} sub="allowed" />
          <Arrow x1={472} y1={183} x2={536} y2={183} tone="ok" />
          <Node x={536} y={70} w={96} title="other hosts" sub="blocked" />
          <Arrow x1={344} y1={170} x2={536} y2={102} tone="blocked" />
        </>
      ) : (
        <>
          <Node x={536} y={160} w={96} title={restricted ? host : "any host"} sub="allowed" />
          <Arrow x1={344} y1={183} x2={536} y2={183} tone="ok" />
          {restricted && (
            <>
              <Node x={536} y={70} w={96} title="other hosts" sub="blocked" />
              <Arrow x1={344} y1={170} x2={536} y2={102} tone="blocked" />
            </>
          )}
        </>
      )}
    </svg></div>
  );
}
