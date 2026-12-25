import { describe, expect, it } from "vitest";
import type { KubePod, PiNode } from "@/api/types";
import { FAILOVER_TOLERATION_SECONDS, failoverNote, failoverObjects, failoverProblems, placement } from "./k8sfailover";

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
  it("answers on the chosen port on every node, in its own project namespace", () => {
    const svc = objs.find((o) => o.kind === "Service")!;
    expect(svc.spec.type).toBe("LoadBalancer");
    expect(svc.spec.ports[0]).toMatchObject({ port: 8085, targetPort: 80 });
    expect(objs.every((o) => o.kind === "Namespace" || o.metadata.namespace === "pi-failover-lab")).toBe(true);
  });
});

describe("failoverProblems", () => {
  it("wants more than one copy and a port K3s does not keep", () => {
    expect(failoverProblems({ project: "p", replicas: 3, port: 8085 })).toEqual([]);
    expect(failoverProblems({ project: "p", replicas: 1, port: 8085 })).toHaveLength(1);
    expect(failoverProblems({ project: "p", replicas: 3, port: 80 })).toHaveLength(1);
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
