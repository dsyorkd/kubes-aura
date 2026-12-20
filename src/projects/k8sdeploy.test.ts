import { describe, expect, it } from "vitest";
import type { KubePod, KubeService, KubeWorkload } from "@/api/types";
import { PROJECT_LABEL, deployProblems, makePassword, manifestFor, namespaceFor, partStatus, siteAddress, webDbObjects, type WebDbDeploy } from "./k8sdeploy";

const base: WebDbDeploy = { project: "web-db-lb", webReplicas: 2, database: "app", user: "app", password: "s3cretpass", webPort: 8082 };
const kinds = (o: object[]) => o.map((x) => (x as { kind: string }).kind);
// Manifest objects are checked field by field, so they are read loosely here.
type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const find = (o: object[], kind: string, name?: string) => (o as Obj[]).find((x) => x.kind === kind && (!name || x.metadata.name === name)) as Obj;

describe("webDbObjects", () => {
  it("builds the namespace, secret, volume, two apps and two services", () => {
    expect(kinds(webDbObjects(base))).toEqual(["Namespace", "Secret", "PersistentVolumeClaim", "Deployment", "Service", "Deployment", "Service"]);
  });
  it("labels the namespace so the controller may remove it, and puts everything inside it", () => {
    const o = webDbObjects(base);
    expect(find(o, "Namespace").metadata).toEqual({ name: "pi-web-db-lb", labels: { [PROJECT_LABEL]: "web-db-lb" } });
    for (const x of o.filter((y) => (y as Obj).kind !== "Namespace")) expect((x as Obj).metadata.namespace).toBe(namespaceFor("web-db-lb"));
  });
  it("runs as many web servers as asked behind a LoadBalancer on the chosen port", () => {
    const o = webDbObjects({ ...base, webReplicas: 3, webPort: 9090 });
    expect(find(o, "Deployment", "wordpress").spec.replicas).toBe(3);
    expect(find(o, "Service", "wordpress").spec).toMatchObject({ type: "LoadBalancer", ports: [{ port: 9090, targetPort: 80 }] });
  });
  it("keeps the password in a secret, never in the pod spec", () => {
    const text = manifestFor(webDbObjects(base));
    expect(find(webDbObjects(base), "Secret").stringData.password).toBe("s3cretpass");
    expect(text.match(/s3cretpass/g)).toHaveLength(1);
  });
  it("pins a part to a node only when asked", () => {
    const free = webDbObjects(base);
    expect(find(free, "Deployment", "mariadb").spec.template.spec.nodeSelector).toBeUndefined();
    const pinned = webDbObjects({ ...base, dbNode: "pi-05", webNode: "k3s-01" });
    expect(find(pinned, "Deployment", "mariadb").spec.template.spec.nodeSelector).toEqual({ "kubernetes.io/hostname": "pi-05" });
    expect(find(pinned, "Deployment", "wordpress").spec.template.spec.nodeSelector).toEqual({ "kubernetes.io/hostname": "k3s-01" });
  });
  it("is escaped, so odd settings cannot add objects", () => {
    const docs = manifestFor(webDbObjects({ ...base, password: "x\"\n---\nkind: Evil" })).split("\n---\n");
    expect(docs).toHaveLength(7);
    docs.forEach((d) => expect(() => JSON.parse(d)).not.toThrow());
  });
});

describe("deployProblems", () => {
  it("accepts good settings", () => expect(deployProblems(base)).toEqual([]));
  it("rejects bad names, port, password and counts", () => {
    expect(deployProblems({ ...base, database: "Bad-Name", user: "1x", webPort: 0, password: "short", webReplicas: 9 })).toHaveLength(5);
  });
  it("rejects a node name Kubernetes cannot use", () => expect(deployProblems({ ...base, dbNode: "bad node!" })).toHaveLength(1));
});

describe("makePassword", () => {
  it("is long enough and printable", () => {
    const p = makePassword();
    expect(p).toMatch(/^[A-Za-z0-9]{20}$/);
    expect(makePassword()).not.toBe(p);
  });
});

const wl = (name: string, ready: number, desired: number) => ({ kind: "Deployment", name, namespace: "pi-x", ready, desired, images: [] } as unknown as KubeWorkload);
const pod = (name: string, status: string, extra: Partial<KubePod> = {}) => ({ name, namespace: "pi-x", phase: "Running", status, ready: "0/1", restarts: 0, node_name: "n", ...extra } as KubePod);

describe("partStatus", () => {
  it("waits until the workload exists", () => expect(partStatus("mariadb", [], []).state).toBe("waiting"));
  it("is running when every copy is ready", () => expect(partStatus("wordpress", [wl("wordpress", 2, 2)], [])).toMatchObject({ state: "running", detail: "2 of 2 ready" }));
  it("is starting while some are not ready", () => expect(partStatus("wordpress", [wl("wordpress", 1, 2)], [pod("wordpress-a", "Running")])).toMatchObject({ state: "starting", detail: "1 of 2 ready" }));
  it("names a pod that cannot pull its image", () => {
    const s = partStatus("mariadb", [wl("mariadb", 0, 1)], [pod("mariadb-abc", "ImagePullBackOff")]);
    expect(s).toEqual({ name: "mariadb", state: "failed", detail: "mariadb-abc is ImagePullBackOff" });
  });
  it("says when a pod is waiting for a node with room", () => {
    const s = partStatus("mariadb", [wl("mariadb", 0, 1)], [pod("mariadb-abc", "Pending", { phase: "Pending", node_name: "" })]);
    expect(s.state).toBe("starting");
    expect(s.detail).toMatch(/waiting for a node with room/);
  });
});

describe("siteAddress", () => {
  const svc = (ips: string[], ports: string[]) => [{ name: "wordpress", external_ips: ips, ports } as KubeService];
  it("uses the load balancer's address and the service port", () => expect(siteAddress(svc(["192.168.4.20"], ["8082:31000/TCP"]))).toBe("http://192.168.4.20:8082/"));
  it("falls back to a node address and drops port 80", () => expect(siteAddress(svc([], ["80:31000/TCP"]), "10.0.0.5")).toBe("http://10.0.0.5/"));
  it("has no address until there is one", () => expect(siteAddress(svc([], ["8082/TCP"]))).toBeUndefined());
});
