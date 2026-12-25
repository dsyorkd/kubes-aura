import type { JoinRequest } from "@/api/types";

/** The node reported an address other than the one it connected from, which is normal behind NAT but worth a look. */
export const addressDiffers = (r: Pick<JoinRequest, "ip_address" | "remote_addr">) =>
  !!r.remote_addr && !!r.ip_address && r.ip_address !== r.remote_addr;

/** Whole minutes and seconds left, as "4:05", or "expired". */
export function timeLeft(expiresAt: string, now = Date.now()): string {
  const ms = new Date(expiresAt).getTime() - now;
  if (!Number.isFinite(ms) || ms <= 0) return "expired";
  const total = Math.ceil(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** What the admin must know before approving a request for a machine that is already a node, or null for a new machine. */
export function replacementNotice(r: Pick<JoinRequest, "replaces_node">): { text: string; blocked: boolean } | null {
  const n = r.replaces_node;
  if (!n) return null;
  if (n.cluster_id && n.role === "master") {
    const who = n.by_name ? `A machine with a different MAC address asks to join under the name "${n.name}"` : `This machine is already the node "${n.name}"`;
    return { text: `${who}, a server in a cluster. Remove it from the cluster first, then approve again.`, blocked: true };
  }
  const cert = n.fingerprint_changed ? " It also presents a different certificate than the one this controller trusts for that node." : "";
  if (n.by_name) {
    const was = n.mac_address ? ` (MAC ${n.mac_address})` : "";
    return {
      text: `A machine with a different MAC address asks to join under the name "${n.name}", which is already a node${was}. If this is the same machine with a new network card, or a clone, approving moves that node to this MAC address: it keeps its cluster and role, and gets a new access key.${cert} If it is another machine, deny this and give it another name.`,
      blocked: false,
    };
  }
  return { text: `This machine is already the node "${n.name}". Approving replaces that node with this machine and gives it a new access key.${cert}`, blocked: false };
}
