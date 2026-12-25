import { describe, expect, it } from "vitest";
import { manifestFor, namespaceFor, PROJECT_LABEL } from "./k8sdeploy";
import { NODE_DASHBOARD, NODE_EXPORTER_PORT, monitoringObjects, monitoringProblems, type MonitoringDeploy } from "./k8smonitoring";

const base: MonitoringDeploy = { project: "monitoring", password: "longenough", grafanaPort: 3000 };
type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const objs = () => monitoringObjects(base) as Obj[];
const find = (kind: string, name?: string) => objs().find((o) => o.kind === kind && (!name || o.metadata.name === name))!;

describe("monitoringObjects", () => {
  it("makes only namespaced objects, so deleting the namespace removes everything", () => {
    const cluster = objs().filter((o) => ["ClusterRole", "ClusterRoleBinding", "PersistentVolume", "StorageClass"].includes(o.kind));
    expect(cluster).toEqual([]);
    for (const o of objs().filter((x) => x.kind !== "Namespace")) expect(o.metadata.namespace).toBe(namespaceFor("monitoring"));
    expect(find("Namespace").metadata.labels).toEqual({ [PROJECT_LABEL]: "monitoring" });
  });
  it("runs a node exporter on every node, tolerating every taint, and finds them through a headless service", () => {
    const ds = find("DaemonSet", "node-exporter");
    expect(ds.spec.template.spec.tolerations).toEqual([{ operator: "Exists" }]);
    expect(ds.spec.template.spec.hostNetwork).toBe(true);
    expect(find("Service", "node-exporter").spec.clusterIP).toBe("None");
    expect(find("ConfigMap", "prometheus-config").data["prometheus.yml"]).toContain('names: ["node-exporter"]');
  });
  it("keeps off port 9100, which a node exporter installed on the node itself usually holds", () => {
    expect(NODE_EXPORTER_PORT).not.toBe(9100);
    const c = find("DaemonSet", "node-exporter").spec.template.spec.containers[0];
    expect(c.args).toContain(`--web.listen-address=:${NODE_EXPORTER_PORT}`);
    expect(c.ports).toEqual([{ containerPort: NODE_EXPORTER_PORT }]);
    expect(find("ConfigMap", "prometheus-config").data["prometheus.yml"]).toContain(`port: ${NODE_EXPORTER_PORT}`);
  });
  it("points Grafana at Prometheus and ships a dashboard", () => {
    const cm = find("ConfigMap", "grafana-config").data;
    expect(cm["datasource.yaml"]).toContain("http://prometheus:9090");
    expect(JSON.parse(cm["nodes.json"]).panels).toHaveLength(NODE_DASHBOARD.panels.length);
    expect(NODE_DASHBOARD.panels.map((p) => p.title)).toEqual(["CPU busy", "Memory used", "Disk used", "Temperature"]);
  });
  it("exposes only Grafana, on the chosen port, and keeps the password in a secret", () => {
    expect(find("Service", "grafana").spec).toMatchObject({ type: "LoadBalancer", ports: [{ port: 3000, targetPort: 3000 }] });
    expect(find("Service", "prometheus").spec.type).toBeUndefined();
    expect(manifestFor(objs()).match(/longenough/g)).toHaveLength(1);
  });
  it("pins a part only when asked", () => {
    expect(find("Deployment", "grafana").spec.template.spec.nodeSelector).toBeUndefined();
    const pinned = monitoringObjects({ ...base, grafanaNode: "pi-04" }) as Obj[];
    expect(pinned.find((o) => o.metadata.name === "grafana" && o.kind === "Deployment")!.spec.template.spec.nodeSelector).toEqual({ "kubernetes.io/hostname": "pi-04" });
  });
  it("is valid JSON documents even with odd passwords", () => {
    const docs = manifestFor(monitoringObjects({ ...base, password: 'x"\n---\nkind: Evil' })).split("\n---\n");
    docs.forEach((d) => expect(() => JSON.parse(d)).not.toThrow());
    expect(docs).toHaveLength(monitoringObjects(base).length);
  });
});

describe("monitoringProblems", () => {
  it("accepts good settings", () => expect(monitoringProblems(base)).toEqual([]));
  it("rejects a short password, bad port and bad node", () => {
    expect(monitoringProblems(base)).toEqual([]);
    for (const grafanaPort of [22, 6443, 8080, 8081, 19999, 31999, 1023]) expect(monitoringProblems({ ...base, grafanaPort }), String(grafanaPort)).toHaveLength(1);
    expect(monitoringProblems({ ...base, password: "short", grafanaPort: 0, grafanaNode: "bad node" })).toHaveLength(3);
  });
});
