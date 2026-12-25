import type { AppStatus, PiNode } from "@/api/types";

/** Bytes in a gigabyte, as nodes report memory. */
export const GB = 1024 ** 3;

/** "pi-03 · 4 GB · 192.168.1.5": how a node is named in a list of choices. */
export const describeNode = (n: PiNode) => `${n.name} · ${n.memory ? `${Math.round(n.memory / GB)} GB` : "? GB"} · ${n.ip_address}`;

/** The badge for an app's state, in the words the status badge knows. */
export const appBadge = (s?: Pick<AppStatus, "phase">) =>
  s?.phase === "running" ? "ready" : s?.phase === "failed" ? "failed" : s?.phase === "stopped" ? "maintenance" : "provisioning";

/** True when a node's agent says it does not know the app: it is older than the app. */
export const agentLacksApp = (error: unknown, app: string) => error instanceof Error && error.message.toLowerCase().includes(`unknown app "${app}"`);
