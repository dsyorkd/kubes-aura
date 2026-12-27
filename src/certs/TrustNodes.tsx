import { useState } from "react";
import { api } from "@/api/client";
import { useNodes, type SystemChangePlan, type SystemChangeRequest, type SystemChangeResult } from "@/api/hooks";
import { Button, Card } from "@/components/ui";
import type { PiNode } from "@/api/types";

/** The change that makes one node trust the CA. The node itself checks the certificate and refuses a bad one. */
export function trustRequest(pem: string, ack: boolean): SystemChangeRequest {
  return { kind: "certificate", cert_action: "add", cert_pem: pem.trim(), ack_risk: ack || undefined };
}

/** What happened on one node. */
export type NodeTrust = { node: PiNode; state: "ready" | "refused" | "failed" | "done" | "skipped"; note?: string };

/**
 * Nodes that are being set up or are being upgraded have an agent that is stopped on purpose, so they are left out
 * and said so. Every other node is asked, whatever its cluster status: a node that has joined but is not in a cluster
 * is "discovered" (shown as available) and is the normal case. A node whose agent cannot be reached shows up as
 * failed, with the reason, instead of silently missing.
 */
const LEFT_OUT: Record<string, string> = {
  provisioning: "it is being set up; try again when it has finished",
  maintenance: "it is in maintenance, so its agent is stopped on purpose",
};

export function askableNodes(nodes: PiNode[]): PiNode[] {
  return nodes.filter((n) => !LEFT_OUT[n.status]);
}

/** The nodes that were not asked, each with why. */
export function skippedNodes(nodes: PiNode[]): NodeTrust[] {
  return nodes.filter((n) => LEFT_OUT[n.status]).map((node) => ({ node, state: "skipped" as const, note: LEFT_OUT[node.status] }));
}

/** Turns a node's plan into a row. A refusal ("already trusted") is shown, not treated as an error. */
export function rowFromPlan(node: PiNode, plan: SystemChangePlan): NodeTrust {
  return plan.refused ? { node, state: "refused", note: plan.refused } : { node, state: "ready" };
}

/** A change worked only when the controller confirmed it; any other end is shown as a failure, in the node's words. */
export function rowFromResult(node: PiNode, res: SystemChangeResult): NodeTrust {
  return res.state === "confirmed" ? { node, state: "done" } : { node, state: "failed", note: res.detail || res.state.replace(/_/g, " ") };
}

/** Counts rows by state, for the one-line summary. */
export function tally(rows: NodeTrust[]): Record<NodeTrust["state"], number> {
  const out = { ready: 0, refused: 0, failed: 0, done: 0, skipped: 0 };
  for (const r of rows) out[r.state]++;
  return out;
}

const root = (nodeId: number, path: string) => `/nodes/${nodeId}/system/changes${path}`;

/**
 * Makes the nodes trust the CA, so programs on them accept certificates it signed. It asks every ready node what
 * would change first, shows the answers, and changes nothing until an admin ticks the box and presses the button.
 */
export function TrustNodes() {
  const nodes = useNodes();
  const [rows, setRows] = useState<NodeTrust[] | null>(null);
  const [pem, setPem] = useState("");
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const all = nodes.data?.nodes ?? [];
  const list = askableNodes(all);

  async function review() {
    setBusy(true);
    setError("");
    setAck(false);
    try {
      const text = await api.text("/ca/certificate");
      setPem(text);
      const out: NodeTrust[] = [];
      for (const node of list) {
        try {
          out.push(rowFromPlan(node, await api.post<SystemChangePlan>(root(node.id, "/plan"), trustRequest(text, false))));
        } catch (e) {
          out.push({ node, state: "failed", note: (e as Error).message });
        }
      }
      setRows([...out, ...skippedNodes(all)]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function apply() {
    if (!rows) return;
    setBusy(true);
    const out: NodeTrust[] = [];
    for (const r of rows) {
      if (r.state !== "ready") { out.push(r); continue; }
      try {
        const res = await api.post<SystemChangeResult>(root(r.node.id, ""), trustRequest(pem, true));
        out.push(rowFromResult(r.node, res));
      } catch (e) {
        out.push({ node: r.node, state: "failed", note: (e as Error).message });
      }
    }
    setRows(out);
    setAck(false);
    setBusy(false);
  }

  const t = rows ? tally(rows) : null;
  return (
    <Card title="Trust this authority on your nodes">
      <p className="text-sm text-slate-300">
        Adds the CA to each node's trusted list, so programs on the node accept certificates it signs. This changes the
        node as root, so you see what each node would do before anything happens.
      </p>
      <Button className="mt-3" variant="outline" onClick={review} disabled={busy || list.length === 0}>Review {list.length} node{list.length === 1 ? "" : "s"}</Button>
      {error && <p role="alert" className="mt-2 text-sm text-rose-300">{error}</p>}
      {rows && t && (
        <div className="mt-3 space-y-2">
          <ul className="divide-y divide-slate-700/60 text-sm">
            {rows.map((r) => (
              <li key={r.node.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span className="font-medium text-slate-100">{r.node.name}</span>
                <span className={r.state === "failed" ? "text-rose-300" : "text-slate-400"}>{stateWords[r.state]}{r.note ? `: ${r.note}` : ""}</span>
              </li>
            ))}
          </ul>
          {t.ready > 0 && (
            <>
              <label className="flex items-start gap-2 text-sm text-slate-300">
                <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-1" />
                <span>I understand that anyone holding this authority's key can make certificates every program on these nodes will accept. Check the fingerprint above first.</span>
              </label>
              <Button onClick={apply} disabled={!ack || busy}>Trust on {t.ready} node{t.ready === 1 ? "" : "s"}</Button>
            </>
          )}
        </div>
      )}
    </Card>
  );
}

const stateWords: Record<NodeTrust["state"], string> = {
  ready: "will trust the CA",
  refused: "left as it is",
  failed: "could not be checked or changed",
  done: "now trusts the CA",
  skipped: "not asked",
};
