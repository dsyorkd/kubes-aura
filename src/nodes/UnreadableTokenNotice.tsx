import type { PiNode } from "@/api/types";

/** Tells the user that a node's stored agent token cannot be read, and what to do about it. */
export default function UnreadableTokenNotice({ node }: Readonly<{ node: Pick<PiNode, "secret_unreadable"> }>) {
  if (!node.secret_unreadable) return null;
  return (
    <div role="alert" className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-200">
      This node's stored agent token cannot be read, so nothing is sent to its agent. Enrol the node again (join it with a
      new token and choose Replace) to give it a new one.
    </div>
  );
}
