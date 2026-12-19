import type { PiNode } from "@/api/types";

export type ToolId = "grafana" | "prometheus" | "loki" | "alertmanager" | "uptime-kuma" | "netdata";

export interface Tool {
  id: ToolId;
  name: string;
  /** One friendly sentence on what it is for. */
  does: string;
  defaultPort: number;
  /** Path appended to the saved address when opening or checking it. */
  path: string;
  /** Grafana and friends can usefully be shown inside Pi Controller. */
  embeddable: boolean;
}

export const TOOLS: Tool[] = [
  { id: "grafana", name: "Grafana", does: "Dashboards and graphs for everything below.", defaultPort: 3000, path: "/", embeddable: true },
  { id: "prometheus", name: "Prometheus", does: "Collects and stores metrics from your nodes over time.", defaultPort: 9090, path: "/", embeddable: false },
  { id: "loki", name: "Loki", does: "Keeps logs from every node so you can search them in one place.", defaultPort: 3100, path: "/ready", embeddable: false },
  { id: "alertmanager", name: "Alertmanager", does: "Tells you when something breaks, instead of you having to look.", defaultPort: 9093, path: "/", embeddable: false },
  { id: "uptime-kuma", name: "Uptime Kuma", does: "A friendly status page that pings your services.", defaultPort: 3001, path: "/", embeddable: true },
  { id: "netdata", name: "Netdata", does: "Zero-config live charts for a single machine.", defaultPort: 19999, path: "/", embeddable: true },
];

export type Saved = Partial<Record<ToolId, string>>;

const KEY = "pi-controller.observability";

/** Accepts only http(s) addresses and returns a clean origin+path, or undefined. */
export function cleanUrl(raw: string): string | undefined {
  const text = raw.trim();
  if (!text) return undefined;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `http://${text}`;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== "http:" && u.protocol !== "https:") return undefined;
    if (u.username || u.password) return undefined; // never store credentials in the browser
    return u.origin + u.pathname.replace(/\/+$/, "");
  } catch {
    return undefined;
  }
}

export function loadSaved(storage: Pick<Storage, "getItem"> = localStorage): Saved {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(KEY) ?? "{}");
    const out: Saved = {};
    for (const t of TOOLS) {
      const v = typeof parsed === "object" && parsed ? (parsed as Record<string, unknown>)[t.id] : undefined;
      const url = typeof v === "string" ? cleanUrl(v) : undefined;
      if (url) out[t.id] = url;
    }
    return out;
  } catch {
    return {};
  }
}

export function save(saved: Saved, storage: Pick<Storage, "setItem"> = localStorage) {
  storage.setItem(KEY, JSON.stringify(saved));
}

/** Where a tool probably lives if it runs on the given node. */
export const guessUrl = (tool: Tool, node: Pick<PiNode, "ip_address">) => `http://${node.ip_address}:${tool.defaultPort}`;

const hosts = (nodes: PiNode[], port: number) =>
  nodes.filter((n) => n.ip_address).map((n) => `'${n.ip_address}:${port}'`).join(", ");

/** A ready-to-paste Prometheus scrape config for the registered nodes. */
export function prometheusConfig(nodes: PiNode[]): string {
  const targets = hosts(nodes, 9100);
  const lines = [
    "global:",
    "  scrape_interval: 15s",
    "",
    "scrape_configs:",
    "  - job_name: pi-nodes   # node_exporter on every node",
    "    static_configs:",
    `      - targets: [${targets || "'<pi-ip>:9100'"}]`,
  ];
  return lines.join("\n") + "\n";
}

/** One-liner that installs node_exporter on a node (Debian / Raspberry Pi OS). */
export const NODE_EXPORTER_INSTALL = "sudo apt-get update && sudo apt-get install -y prometheus-node-exporter";

/** Promtail config that ships a node's logs to Loki. */
export function promtailConfig(lokiUrl: string, node: Pick<PiNode, "name">): string {
  return [
    "server:",
    "  http_listen_port: 9080",
    "positions:",
    "  filename: /var/lib/promtail/positions.yaml",
    "clients:",
    `  - url: ${lokiUrl.replace(/\/+$/, "")}/loki/api/v1/push`,
    "scrape_configs:",
    "  - job_name: system",
    "    static_configs:",
    "      - targets: [localhost]",
    "        labels:",
    "          job: varlogs",
    `          host: ${JSON.stringify(node.name)}`,
    "          __path__: /var/log/*.log",
    "",
  ].join("\n");
}

/** The three signals, in the order a beginner should meet them. */
export const SIGNALS = [
  { name: "Metrics", tool: "Prometheus", question: "How busy is it right now, and how has that changed?" },
  { name: "Logs", tool: "Loki", question: "What did it say just before it broke?" },
  { name: "Alerts", tool: "Alertmanager", question: "Can it tell me before I notice?" },
];
