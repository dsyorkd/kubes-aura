import { useEffect, useRef, useState } from "react";
import type { PiNode } from "@/api/types";

export interface Sample { at: number; ready: number; total: number; }

const MAX = 60;

/** Appends a sample, skipping repeats of the same timestamp bucket and capping length. */
export function pushSample(history: Sample[], s: Sample): Sample[] {
  const last = history[history.length - 1];
  if (last && s.at - last.at < 1000) return history;
  return [...history, s].slice(-MAX);
}

export const sampleOf = (nodes: PiNode[], at = Date.now()): Sample => ({
  at, total: nodes.length, ready: nodes.filter((n) => n.status === "ready").length,
});

/** Fleet health since the page opened. The controller keeps no history yet, so this lives in the browser. */
export function useFleetHistory(nodes: PiNode[] | undefined, stamp: number): Sample[] {
  const [history, setHistory] = useState<Sample[]>([]);
  const seen = useRef(0);
  useEffect(() => {
    if (!nodes || !stamp || stamp === seen.current) return;
    seen.current = stamp;
    setHistory((h) => pushSample(h, sampleOf(nodes, stamp)));
  }, [nodes, stamp]);
  return history;
}

/** "3m ago" style age for a last-seen timestamp. */
export function ago(iso: string | undefined, now = Date.now()): string {
  if (!iso || iso.startsWith("0001")) return "never";
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
