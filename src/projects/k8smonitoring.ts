import { PROJECT_LABEL, namespaceFor } from "./k8sdeploy";

/** What the monitoring project needs to build its manifests. */
export interface MonitoringDeploy {
  project: string;
  /** Grafana's admin password. */
  password: string;
  grafanaPort: number;
  /** Kubernetes node names to pin a part to; leave out to let Kubernetes choose. */
  grafanaNode?: string;
  prometheusNode?: string;
}

const DNS_LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

export function monitoringProblems(d: MonitoringDeploy): string[] {
  const out: string[] = [];
  if (!/^[\x21-\x7e]{8,128}$/.test(d.password)) out.push("The Grafana password should be 8 to 128 printable characters without spaces.");
  if (!Number.isInteger(d.grafanaPort) || d.grafanaPort < 1 || d.grafanaPort > 65535) out.push("The Grafana port should be a number from 1 to 65535.");
  for (const n of [d.grafanaNode, d.prometheusNode]) if (n && !DNS_LABEL.test(n.toLowerCase())) out.push(`"${n}" is not a node name Kubernetes can use.`);
  return out;
}

/**
 * The node exporter shares each node's network, so its port must be free on the host. 9100 is the usual
 * node exporter port and is often already taken by one installed on the node itself (the pod then crashes
 * with "address already in use"), so use a different one.
 */
export const NODE_EXPORTER_PORT = 19100;

const PROMETHEUS_CONFIG = `global:
  scrape_interval: 30s
scrape_configs:
  - job_name: prometheus
    static_configs:
      - targets: ["localhost:9090"]
  - job_name: nodes
    dns_sd_configs:
      - names: ["node-exporter"]
        type: A
        port: ${NODE_EXPORTER_PORT}
`;

const DATASOURCE = `apiVersion: 1
datasources:
  - name: Prometheus
    type: prometheus
    access: proxy
    url: http://prometheus:9090
    isDefault: true
`;

const DASHBOARD_PROVIDER = `apiVersion: 1
providers:
  - name: nodes
    type: file
    options:
      path: /var/lib/grafana-dashboards
`;

const panel = (id: number, title: string, expr: string, unit: string, x: number, y: number) => ({
  id, title, type: "timeseries", datasource: { type: "prometheus" }, gridPos: { x, y, w: 12, h: 8 },
  fieldConfig: { defaults: { unit }, overrides: [] },
  targets: [{ refId: "A", expr, legendFormat: "{{instance}}" }],
});

/** A small dashboard: one chart each for CPU, memory, disk and temperature, with a line per node. */
export const NODE_DASHBOARD = {
  uid: "pi-nodes", title: "Your nodes", schemaVersion: 39, version: 1, refresh: "30s", time: { from: "now-1h", to: "now" },
  panels: [
    panel(1, "CPU busy", '100 - avg by (instance) (rate(node_cpu_seconds_total{mode="idle"}[2m])) * 100', "percent", 0, 0),
    panel(2, "Memory used", "(1 - node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes) * 100", "percent", 12, 0),
    panel(3, "Disk used", '(1 - node_filesystem_avail_bytes{mountpoint="/",fstype!="tmpfs"} / node_filesystem_size_bytes{mountpoint="/",fstype!="tmpfs"}) * 100', "percent", 0, 8),
    panel(4, "Temperature", "node_thermal_zone_temp", "celsius", 12, 8),
  ],
};

const labels = (app: string, project: string) => ({ app, [PROJECT_LABEL]: project });
const pin = (node?: string) => (node ? { nodeSelector: { "kubernetes.io/hostname": node } } : {});

/**
 * Node exporters on every node, Prometheus collecting from them, and Grafana drawing a ready-made dashboard.
 * Everything lives in one namespace and uses no cluster-wide objects, so deleting the namespace removes it all.
 */
export function monitoringObjects(d: MonitoringDeploy): object[] {
  const ns = namespaceFor(d.project);
  const meta = (name: string, app = name) => ({ name, namespace: ns, labels: labels(app, d.project) });
  const claim = (name: string, app: string, size: string) => ({
    apiVersion: "v1", kind: "PersistentVolumeClaim", metadata: meta(name, app),
    spec: { accessModes: ["ReadWriteOnce"], resources: { requests: { storage: size } } },
  });
  return [
    { apiVersion: "v1", kind: "Namespace", metadata: { name: ns, labels: { [PROJECT_LABEL]: d.project } } },
    { apiVersion: "v1", kind: "Secret", metadata: meta("grafana-admin", "grafana"), type: "Opaque", stringData: { password: d.password } },
    {
      apiVersion: "apps/v1", kind: "DaemonSet", metadata: meta("node-exporter"),
      spec: {
        selector: { matchLabels: { app: "node-exporter" } },
        template: {
          metadata: { labels: labels("node-exporter", d.project) },
          spec: {
            hostNetwork: true, hostPID: true, tolerations: [{ operator: "Exists" }],
            containers: [{
              name: "node-exporter", image: "prom/node-exporter:v1.8.2@sha256:4032c6d5bfd752342c3e631c2f1de93ba6b86c41db6b167b9a35372c139e7706",
              args: ["--path.rootfs=/host", `--web.listen-address=:${NODE_EXPORTER_PORT}`],
              ports: [{ containerPort: NODE_EXPORTER_PORT }],
              volumeMounts: [{ name: "root", mountPath: "/host", readOnly: true }],
              resources: { requests: { memory: "32Mi", cpu: "20m" } },
            }],
            volumes: [{ name: "root", hostPath: { path: "/" } }],
          },
        },
      },
    },
    // Headless: its DNS name lists every node exporter's address, which is how Prometheus finds them.
    { apiVersion: "v1", kind: "Service", metadata: meta("node-exporter"), spec: { clusterIP: "None", selector: { app: "node-exporter" }, ports: [{ port: NODE_EXPORTER_PORT }] } },
    { apiVersion: "v1", kind: "ConfigMap", metadata: meta("prometheus-config", "prometheus"), data: { "prometheus.yml": PROMETHEUS_CONFIG } },
    claim("prometheus-data", "prometheus", "5Gi"),
    {
      apiVersion: "apps/v1", kind: "Deployment", metadata: meta("prometheus"),
      spec: {
        replicas: 1, strategy: { type: "Recreate" }, selector: { matchLabels: { app: "prometheus" } },
        template: {
          metadata: { labels: labels("prometheus", d.project) },
          spec: {
            ...pin(d.prometheusNode),
            securityContext: { runAsUser: 65534, runAsGroup: 65534, fsGroup: 65534 },
            containers: [{
              name: "prometheus", image: "prom/prometheus:v2.55.1@sha256:2659f4c2ebb718e7695cb9b25ffa7d6be64db013daba13e05c875451cf51b0d3",
              args: ["--config.file=/etc/prometheus/prometheus.yml", "--storage.tsdb.path=/prometheus", "--storage.tsdb.retention.time=7d"],
              ports: [{ containerPort: 9090 }],
              volumeMounts: [{ name: "config", mountPath: "/etc/prometheus" }, { name: "data", mountPath: "/prometheus" }],
              readinessProbe: { httpGet: { path: "/-/ready", port: 9090 }, periodSeconds: 5 },
              resources: { requests: { memory: "256Mi", cpu: "100m" } },
            }],
            volumes: [{ name: "config", configMap: { name: "prometheus-config" } }, { name: "data", persistentVolumeClaim: { claimName: "prometheus-data" } }],
          },
        },
      },
    },
    { apiVersion: "v1", kind: "Service", metadata: meta("prometheus"), spec: { selector: { app: "prometheus" }, ports: [{ port: 9090 }] } },
    {
      apiVersion: "v1", kind: "ConfigMap", metadata: meta("grafana-config", "grafana"),
      data: { "datasource.yaml": DATASOURCE, "providers.yaml": DASHBOARD_PROVIDER, "nodes.json": JSON.stringify(NODE_DASHBOARD) },
    },
    claim("grafana-data", "grafana", "1Gi"),
    {
      apiVersion: "apps/v1", kind: "Deployment", metadata: meta("grafana"),
      spec: {
        replicas: 1, strategy: { type: "Recreate" }, selector: { matchLabels: { app: "grafana" } },
        template: {
          metadata: { labels: labels("grafana", d.project) },
          spec: {
            ...pin(d.grafanaNode),
            securityContext: { fsGroup: 472 },
            containers: [{
              name: "grafana", image: "grafana/grafana:11.3.0@sha256:a0f881232a6fb71a0554a47d0fe2203b6888fe77f4cefb7ea62bed7eb54e13c3", ports: [{ containerPort: 3000 }],
              env: [
                { name: "GF_SECURITY_ADMIN_PASSWORD", valueFrom: { secretKeyRef: { name: "grafana-admin", key: "password" } } },
                { name: "GF_USERS_ALLOW_SIGN_UP", value: "false" },
              ],
              volumeMounts: [
                { name: "data", mountPath: "/var/lib/grafana" },
                { name: "config", mountPath: "/etc/grafana/provisioning/datasources/datasource.yaml", subPath: "datasource.yaml" },
                { name: "config", mountPath: "/etc/grafana/provisioning/dashboards/providers.yaml", subPath: "providers.yaml" },
                { name: "config", mountPath: "/var/lib/grafana-dashboards/nodes.json", subPath: "nodes.json" },
              ],
              readinessProbe: { httpGet: { path: "/api/health", port: 3000 }, periodSeconds: 5 },
              resources: { requests: { memory: "128Mi", cpu: "100m" } },
            }],
            volumes: [{ name: "data", persistentVolumeClaim: { claimName: "grafana-data" } }, { name: "config", configMap: { name: "grafana-config" } }],
          },
        },
      },
    },
    { apiVersion: "v1", kind: "Service", metadata: meta("grafana"), spec: { type: "LoadBalancer", selector: { app: "grafana" }, ports: [{ port: d.grafanaPort, targetPort: 3000 }] } },
  ];
}
