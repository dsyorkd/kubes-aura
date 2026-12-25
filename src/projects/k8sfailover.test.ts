import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { KubePod, PiNode } from "@/api/types";
import { FAILOVER_TOLERATION_SECONDS, failoverNote, failoverObjects, failoverProblems, linkNodeOf, placement, workerToUnplug } from "./k8sfailover";
import { RESERVED_PORTS, portProblem } from "./ports";
import { manifestFor } from "./k8sdeploy";

const node = (name: string, status = "ready") => ({ name, node_name: name, ip_address: `10.0.0.${name.length}`, status }) as PiNode;
const pod = (name: string, node_name: string, status = "Running") => ({ name, namespace: "pi-failover-lab", node_name, status }) as KubePod;

describe("failoverObjects", () => {
  const objs = failoverObjects({ project: "failover-lab", replicas: 3, port: 8085 }) as Array<Record<string, any>>; // eslint-disable-line @typescript-eslint/no-explicit-any
  it("pins the image to a digest and keeps the readable tag", () => {
    expect(JSON.stringify(objs)).toMatch(/"image":"traefik\/whoami:v1\.10\.3@sha256:[0-9a-f]{64}"/);
  });
  it("spreads the copies over the nodes and lets them leave a lost node quickly", () => {
    const spec = objs.find((o) => o.kind === "Deployment")!.spec;
    expect(spec.replicas).toBe(3);
    expect(spec.template.spec.topologySpreadConstraints[0].topologyKey).toBe("kubernetes.io/hostname");
    const keys = spec.template.spec.tolerations.map((t: { key: string; tolerationSeconds: number }) => [t.key, t.tolerationSeconds]);
    expect(keys).toEqual([["node.kubernetes.io/unreachable", FAILOVER_TOLERATION_SECONDS], ["node.kubernetes.io/not-ready", FAILOVER_TOLERATION_SECONDS]]);
  });
  it("runs as nobody with no privileges", () => {
    const c = objs.find((o) => o.kind === "Deployment")!.spec.template.spec.containers[0];
    expect(c.securityContext).toMatchObject({ runAsNonRoot: true, runAsUser: 65534, allowPrivilegeEscalation: false, capabilities: { drop: ["ALL"] } });
  });
  it("answers on the chosen port on every node, in its own project namespace", () => {
    const svc = objs.find((o) => o.kind === "Service")!;
    expect(svc.spec.type).toBe("LoadBalancer");
    expect(svc.spec.ports[0]).toMatchObject({ port: 8085, targetPort: 8080 });
    expect(objs.every((o) => o.kind === "Namespace" || o.metadata.namespace === "pi-failover-lab")).toBe(true);
  });
});

describe("failoverProblems", () => {
  it("wants more than one copy and a port the nodes do not use", () => {
    expect(failoverProblems({ project: "p", replicas: 3, port: 8086 })).toEqual([]);
    expect(failoverProblems({ project: "p", replicas: 1, port: 8086 })).toHaveLength(1);
    expect(failoverProblems({ project: "p", replicas: 3, port: 80 })).toHaveLength(1);
  });
  it("refuses the ports that would cut a node's own service off, saying which", () => {
    for (const port of [22, 53, 8080, 9090, 9091, 6443, 10250, 2379, 2380, 19100]) {
      const p = failoverProblems({ project: "p", replicas: 3, port });
      expect(p, String(port)).toHaveLength(1);
    }
    expect(failoverProblems({ project: "p", replicas: 3, port: 6443 })[0]).toContain("Kubernetes API");
    expect(failoverProblems({ project: "p", replicas: 3, port: 22 })[0]).toContain("SSH");
  });
});

describe("placement and failoverNote", () => {
  const nodes = [node("pi-a"), node("pi-b"), node("pi-c")];
  it("puts each copy under its node and the unscheduled ones aside", () => {
    const { rows, unplaced } = placement([pod("w1", "pi-a"), pod("w2", "pi-b"), pod("w3", "")], nodes);
    expect(rows.map((r) => r.pods.length)).toEqual([1, 1, 0]);
    expect(unplaced.map((p) => p.name)).toEqual(["w3"]);
  });
  it("says everything is running when all copies run", () => {
    const { rows, unplaced } = placement([pod("w1", "pi-a"), pod("w2", "pi-b"), pod("w3", "pi-c")], nodes);
    expect(failoverNote(rows, unplaced, 3)).toBe("All 3 copies are running, on 3 of 3 nodes.");
  });
  it("explains a lost node and how many copies still answer", () => {
    const lost = [node("pi-a"), node("pi-b", "failed"), node("pi-c")];
    const { rows, unplaced } = placement([pod("w1", "pi-a"), pod("w2", "pi-b"), pod("w3", "pi-c")], lost);
    const note = failoverNote(rows, unplaced, 3);
    expect(note).toContain("pi-b is not ready");
    expect(note).toContain("2 of 3 copies are answering");
  });
  it("waits quietly before anything has started", () => {
    const { rows, unplaced } = placement([], nodes);
    expect(failoverNote(rows, unplaced, 3)).toBe("Waiting for the copies to start.");
  });
});

describe("ports", () => {
  it("accepts 1024 to 65535 and nothing outside, with the edges", () => {
    expect(portProblem(1023, "p")).not.toBeNull();
    expect(portProblem(1024, "p")).toBeNull();
    expect(portProblem(65535, "p")).toBeNull();
    expect(portProblem(65536, "p")).not.toBeNull();
    expect(portProblem(Number.NaN, "p")).not.toBeNull();
    expect(portProblem(8085.5, "p")).not.toBeNull();
  });
  it("refuses every reserved port", () => {
    for (const port of Object.keys(RESERVED_PORTS).map(Number)) expect(portProblem(port, "p"), String(port)).toContain(String(port));
  });
});

describe("which node to unplug", () => {
  const n = (id: number, role: "master" | "worker", status = "ready") => ({ id, name: `n${id}`, role, status }) as PiNode;
  it("takes the link from a server and the worker from the rest", () => {
    const members = [n(1, "master"), n(2, "worker"), n(3, "worker")];
    expect(linkNodeOf(members)?.id).toBe(1);
    expect(workerToUnplug(members, linkNodeOf(members))?.id).toBe(2);
  });
  it("skips a server that is not ready for the link, and a worker that is already down", () => {
    const members = [n(1, "master", "failed"), n(2, "master"), n(3, "worker", "failed"), n(4, "worker")];
    expect(linkNodeOf(members)?.id).toBe(2);
    expect(workerToUnplug(members, linkNodeOf(members))?.id).toBe(4);
  });
  it("finds no worker in a one-node or servers-only cluster", () => {
    expect(workerToUnplug([n(1, "master")], n(1, "master"))).toBeUndefined();
    expect(workerToUnplug([n(1, "master"), n(2, "master")], n(1, "master"))).toBeUndefined();
  });
});

// The same manifest is applied to a real K3s by pi-controller's end-to-end test, from a copy of this file kept there
// (test/e2e/testdata/failover-lab.manifest.yaml). When this fails, the manifest changed: write the new output to this
// file and copy it to that one, so the real cluster keeps being asked for what the page really builds.
describe("the manifest the real-cluster test applies", () => {
  it("is exactly what the page builds with its defaults", () => {
    const file = readFileSync(new URL("./testdata/failover-lab.manifest.yaml", import.meta.url), "utf8");
    expect(file).toBe(manifestFor(failoverObjects({ project: "failover-lab", replicas: 3, port: 8088 })) + "\n");
  });
});
