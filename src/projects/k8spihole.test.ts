import { describe, expect, it } from "vitest";
import { PROJECT_LABEL, manifestFor, namespaceFor } from "./k8sdeploy";
import { piholeObjects, piholeProblems, type PiholeDeploy } from "./k8spihole";

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const base: PiholeDeploy = { project: "pihole", password: "longenough", timezone: "America/Chicago", webPort: 8081, dnsPort: 5300 };
const objs = piholeObjects(base) as Obj[];
const find = (kind: string) => objs.find((o) => o.kind === kind)!;

describe("piholeObjects", () => {
  it("lives in one labelled namespace so removing it removes everything", () => {
    expect(find("Namespace").metadata.labels).toEqual({ [PROJECT_LABEL]: "pihole" });
    for (const o of objs.filter((x) => x.kind !== "Namespace")) expect(o.metadata.namespace).toBe(namespaceFor("pihole"));
  });
  it("answers DNS over UDP and TCP and lists the web port first", () => {
    const ports = find("Service").spec.ports;
    expect(ports[0]).toMatchObject({ name: "web", port: 8081, targetPort: 80 });
    expect(ports.slice(1).map((p: Obj) => `${p.port}/${p.protocol}`)).toEqual(["5300/UDP", "5300/TCP"]);
    expect(find("Service").spec.type).toBe("LoadBalancer");
  });
  it("can answer on the standard port when asked", () => {
    const svc = (piholeObjects({ ...base, dnsPort: 53 }) as Obj[]).find((o) => o.kind === "Service")!;
    expect(svc.spec.ports.slice(1).map((p: Obj) => p.port)).toEqual([53, 53]);
  });
  it("keeps the password in a secret and the settings on a volume", () => {
    expect(manifestFor(objs).match(/longenough/g)).toHaveLength(1);
    expect(find("Deployment").spec.template.spec.volumes[0].persistentVolumeClaim.claimName).toBe("pihole-data");
  });
  it("pins to a node only when asked", () => {
    expect(find("Deployment").spec.template.spec.nodeSelector).toBeUndefined();
    const pinned = (piholeObjects({ ...base, node: "pi-04" }) as Obj[]).find((o) => o.kind === "Deployment")!;
    expect(pinned.spec.template.spec.nodeSelector).toEqual({ "kubernetes.io/hostname": "pi-04" });
  });
});

describe("piholeProblems", () => {
  it("accepts good settings", () => expect(piholeProblems(base)).toEqual([]));
  it("rejects a short password, bad zone, port 53 and a bad node", () => {
    expect(piholeProblems({ ...base, password: "x", timezone: "no spaces allowed", webPort: 53, node: "bad node" })).toHaveLength(4);
    expect(piholeProblems({ ...base, dnsPort: 8081 })).toHaveLength(1);
    expect(piholeProblems({ ...base, dnsPort: 0 })).toHaveLength(1);
  });
});
