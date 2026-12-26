import { useEffect, useState } from "react";
import { nodeStatusLabel } from "@/lib/fleetState";
import type { PiNode } from "@/api/types";

/** Types `lines` out one character at a time; shows them all at once if the user prefers reduced motion. */
function useTypewriter(lines: string[]): string[] {
  const full = lines.join("\n");
  const [n, setN] = useState(0);
  const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  useEffect(() => {
    if (reduced) return;
    setN(0);
    const t = setInterval(() => setN((c) => (c >= full.length ? (clearInterval(t), c) : c + 1)), 18);
    return () => clearInterval(t);
  }, [full, reduced]);
  return (reduced ? full : full.slice(0, n)).split("\n");
}

/** A terminal-style summary of the fleet: the first thing you see on the dashboard. */
export function TerminalHero({ nodes, clusters }: { nodes: PiNode[]; clusters: number }) {
  const ready = nodes.filter((n) => n.status === "ready").length;
  const lines = [
    "$ pi status",
    `${nodes.length} ${nodes.length === 1 ? "node" : "nodes"} · ${ready} ready · ${clusters} ${clusters === 1 ? "cluster" : "clusters"}`,
    ...nodes.slice(0, 5).map((n) => `${n.status === "ready" ? "●" : "○"} ${n.name.padEnd(10)} ${n.ip_address.padEnd(15)} ${nodeStatusLabel(n.status)}`),
  ];
  const shown = useTypewriter(lines);
  return (
    <div className="overflow-hidden rounded-xl border border-cyan-400/20 bg-slate-950/80 font-mono text-sm shadow-glow-sm" role="img" aria-label={`Fleet summary: ${lines[1]}`}>
      <div className="flex items-center gap-1.5 border-b border-slate-700/60 px-3 py-2" aria-hidden>
        <span className="h-2.5 w-2.5 rounded-full bg-rose-400/80" /><span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" /><span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
        <span className="ml-2 text-xs text-slate-500">pi-controller ~ fleet</span>
      </div>
      <pre className="min-h-[9.5rem] overflow-x-auto whitespace-pre p-4 leading-6" aria-hidden>
        {shown.map((l, i) => (
          <div key={i} className={i === 0 ? "text-cyan-300" : l.startsWith("○") ? "text-amber-300" : l.startsWith("●") ? "text-emerald-300" : "text-slate-200"}>
            {l}{i === shown.length - 1 && <span className="caret text-cyan-300">▍</span>}
          </div>
        ))}
      </pre>
    </div>
  );
}
