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
