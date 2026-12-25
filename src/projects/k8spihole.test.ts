import { describe, expect, it } from "vitest";
import { PROJECT_LABEL, manifestFor, namespaceFor } from "./k8sdeploy";
import type { PiNode } from "@/api/types";
import { afterDnsPortChange, fleetDnsNode, piholeObjects, piholeProblems, type PiholeDeploy } from "./k8spihole";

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
  it("rejects a short password, bad zone, web port 53 and a bad node", () => {
    expect(piholeProblems({ ...base, password: "x", timezone: "no spaces allowed", webPort: 53, node: "bad node" })).toHaveLength(4);
    expect(piholeProblems({ ...base, webPort: 8090, dnsPort: 8090 })).toHaveLength(1);
    expect(piholeProblems({ ...base, dnsPort: 0 })).toHaveLength(1);
  });
  it("lets Pi-hole use its own defaults, 8081 and 5300, and refuses other apps' and the nodes' ports", () => {
    expect(piholeProblems({ ...base, webPort: 8081, dnsPort: 5300 })).toEqual([]);
    expect(piholeProblems({ ...base, webPort: 8082 })).toHaveLength(1);
    expect(piholeProblems({ ...base, webPort: 3000 })).toHaveLength(1);
    expect(piholeProblems({ ...base, dnsPort: 6443 })).toHaveLength(1);
    expect(piholeProblems({ ...base, dnsPort: 19999 })).toHaveLength(1);
    expect(piholeProblems({ ...base, dnsPort: 31999 })).toHaveLength(1);
    expect(piholeProblems({ ...base, dnsPort: 1023 })).toHaveLength(1);
  });
});

describe("Pi-hole on port 53", () => {
  const node = (id: number, name: string, ip: string) => ({ id, name, ip_address: ip }) as PiNode;
  const members = [node(1, "pi-03", "192.168.4.12"), node(2, "pi-04", "192.168.4.13")];
  it("needs the box ticked, because K3s opens 53 on every node", () => {
    const p = piholeProblems({ ...base, dnsPort: 53 });
    expect(p).toHaveLength(1);
    expect(p[0]).toContain("Tick the box");
    expect(piholeProblems({ ...base, dnsPort: 53 }, { acknowledged: true })).toEqual([]);
  });
  it("is refused, naming the node, when a node of the cluster serves fleet DNS, even with the box ticked", () => {
    const taken = fleetDnsNode(["192.168.4.12:53"], members);
    expect(taken?.name).toBe("pi-03");
    const p = piholeProblems({ ...base, dnsPort: 53 }, { taken, acknowledged: true });
    expect(p).toHaveLength(1);
    expect(p[0]).toContain("pi-03 already answers DNS on port 53");
  });
  it("finds the node from the listening addresses, and none from other ports, addresses or nothing", () => {
    expect(fleetDnsNode(["[192.168.4.13]:53"], members)?.name).toBe("pi-04");
    expect(fleetDnsNode(["192.168.4.12:5300"], members)).toBeUndefined();
    expect(fleetDnsNode(["10.9.9.9:53"], members)).toBeUndefined();
    expect(fleetDnsNode(null, members)).toBeUndefined();
    expect(fleetDnsNode([], members)).toBeUndefined();
  });
});

describe("the tick for port 53", () => {
  it("is taken away by any change of the port, including going back to 53", () => {
    for (const v of ["5300", "5", "53", ""]) expect(afterDnsPortChange(v)).toEqual({ dnsPort: v, acknowledged: false });
  });
});
