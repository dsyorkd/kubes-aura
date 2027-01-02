import type { LatestReading, PiNode } from "@/api/types";
import { agentProblem, ageWords, staleAge } from "./nodeHistory";

export interface NodeReading { id: number; name: string; cpu?: number; memory?: number }
/** A node with nothing current to draw: what to say instead, so it never looks like zero. */
export interface QuietNode { id: number; name: string; text: string }

/**
 * Splits the fleet into nodes with a current reading (to draw as bars) and nodes without one (to say so, in words).
 * A reading is current by the same rule as the node page (#212): the agent is not unreachable or rejected, and the
 * newest reading is at most five minutes old. A node the controller holds no reading for says so too.
 */
export function splitReadings(nodes: PiNode[], latest: LatestReading[], nowMs = Date.now()): { current: NodeReading[]; quiet: QuietNode[] } {
  const byId = new Map(latest.map((l) => [l.node_id, l]));
  const current: NodeReading[] = [];
  const quiet: QuietNode[] = [];
  for (const n of nodes) {
    const l = byId.get(n.id);
    if (!l) { quiet.push({ id: n.id, name: n.name, text: "No readings yet" }); continue; }
    const age = staleAge([{ t: l.t, v: 0 }], agentProblem(n.agent_state) !== "", nowMs);
    if (age !== undefined) {
      const last = [l.cpu !== undefined ? `CPU ${Math.round(l.cpu)}%` : "", l.memory !== undefined ? `memory ${Math.round(l.memory)}%` : ""].filter(Boolean).join(", ");
      quiet.push({ id: n.id, name: n.name, text: `No new readings. Last was ${last || "nothing readable"}, ${ageWords(age)} ago` });
      continue;
    }
    current.push({ id: n.id, name: n.name, cpu: l.cpu, memory: l.memory });
  }
  return { current, quiet };
}

/** Busiest first, so the node to look at is at the top; a node with no value for this metric is left out of it. */
export function barsFor(rows: NodeReading[], key: "cpu" | "memory"): { label: string; value: number }[] {
  return rows
    .filter((r) => r[key] !== undefined)
    .map((r) => ({ label: r.name, value: r[key]! }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
}
