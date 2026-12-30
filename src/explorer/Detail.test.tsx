import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { KubeNodeDescription, KubePodDescription, KubeWorkloadDescription } from "@/api/types";
import NodesTab from "./NodesTab";
import PodDetail from "./PodDetail";
import WorkloadDetail from "./WorkloadDetail";

let role = "admin";
vi.mock("@/auth/AuthContext", () => ({
  useAuth: () => ({ can: (min: string) => ({ viewer: 0, operator: 1, admin: 2 }[role]! >= ({ viewer: 0, operator: 1, admin: 2 }[min] ?? 9)) }),
}));

function html(node: JSX.Element, seed: (qc: QueryClient) => void) {
  const qc = new QueryClient();
  seed(qc);
  return renderToString(<QueryClientProvider client={qc}>{node}</QueryClientProvider>).split("<!-- -->").join("");
}

const basePod = { name: "web-1", namespace: "d", phase: "Running", status: "Running", ready: "1/1", restarts: 2, node_name: "n1", pod_ip: "10.0.0.9", containers: ["app"], created_at: "2026-01-01T00:00:00Z" };

describe("PodDetail", () => {
  it("shows containers with limits, the last exit, conditions and events", () => {
    const d: KubePodDescription = {
      ...basePod, owner: "ReplicaSet/web-abc", qos: "Burstable",
      container_details: [{ name: "app", image: "nginx:1.27", ready: true, restarts: 2, state: "running", last_exit: "OOMKilled (exit 137)", cpu_request: "100m", memory_limit: "128Mi", ports: ["80/TCP"] }],
      conditions: [{ type: "Ready", status: "True" }, { type: "MemoryPressure", status: "False" }],
      events: [{ type: "Warning", reason: "BackOff", message: "restarting", object: "Pod/web-1", count: 3, last_seen: "2026-01-02T00:00:00Z", namespace: "d" }],
    };
    const out = html(<PodDetail clusterId={1} namespace="d" name="web-1" onClose={() => {}} />, (qc) => qc.setQueryData(["clusters", 1, "k8s", "describe", "pod", "d", "web-1"], d));
    expect(out).toContain("nginx:1.27");
    expect(out).toContain("OOMKilled (exit 137)");
    expect(out).toContain("100m / –");
    expect(out).toContain("– / 128Mi");
    expect(out).toContain("ReplicaSet/web-abc");
    expect(out).toContain("BackOff");
    expect(out).toContain("MemoryPressure: False");
  });
});

describe("WorkloadDetail", () => {
  const d: KubeWorkloadDescription = {
    kind: "Deployment", name: "web", namespace: "d", ready: 1, desired: 2, images: ["nginx:1.27"], created_at: "2026-01-01T00:00:00Z",
    strategy: "RollingUpdate", updated: 1, available: 1, rollout: "progressing", selector: "app=web", conditions: [], pods: [basePod], events: [],
  };
  const seed = (qc: QueryClient) => qc.setQueryData(["clusters", 1, "k8s", "describe", "workload", "Deployment", "d", "web"], d);

  it("shows the rollout state, its pods, and scale and restart for an operator", () => {
    role = "operator";
    const out = html(<WorkloadDetail clusterId={1} kind="Deployment" namespace="d" name="web" onClose={() => {}} onPod={() => {}} />, seed);
    expect(out).toContain("progressing");
    expect(out).toContain("1/2");
    expect(out).toContain("app=web");
    expect(out).toContain("web-1");
    expect(out).toContain("Scale");
    expect(out).toContain("Restart");
  });

  it("is read-only for a viewer", () => {
    role = "viewer";
    const out = html(<WorkloadDetail clusterId={1} kind="Deployment" namespace="d" name="web" onClose={() => {}} onPod={() => {}} />, seed);
    expect(out).not.toContain("Scale");
  });
});

describe("NodesTab", () => {
  const node: KubeNodeDescription = {
    name: "n1", ready: true, roles: ["control-plane"], schedulable: false, kubelet_version: "v1.34.2+k3s1", os: "Debian 13", arch: "arm64", kernel: "6.12", container_runtime: "containerd://2", addresses: ["InternalIP 10.0.0.5"],
    taints: ["k=v:NoSchedule"], cpu_capacity_millicores: 4000, cpu_requested_millicores: 1000, memory_capacity_bytes: 8 * 2 ** 30, memory_requested_bytes: 2 ** 30,
    pod_capacity: 110, pod_count: 12, conditions: [{ type: "Ready", status: "True" }, { type: "DiskPressure", status: "False" }], pods: [],
  };
  it("shows capacity against requests, the cordon state and taints", () => {
    role = "admin";
    const out = html(<NodesTab clusterId={1} />, (qc) => {
      qc.setQueryData(["clusters", 1, "k8s", "objects", { group: "", version: "v1", resource: "nodes" }, ""], [{ name: "n1", created_at: "2026-01-01T00:00:00Z" }]);
      qc.setQueryData(["clusters", 1, "k8s", "describe", "node", "n1"], node);
    });
    expect(out).toContain("CPU requested: 1 cores of 4 cores");
    expect(out).toContain("Pods: 12 of 110");
    expect(out).toContain("Cordoned");
    expect(out).toContain("Uncordon n1");
    expect(out).toContain("k=v:NoSchedule");
    expect(out).toContain("DiskPressure: False");
    expect(out).toContain("arm64");
  });
});

describe("live use", () => {
  const node: KubeNodeDescription = {
    name: "n1", ready: true, roles: [], schedulable: true, kubelet_version: "v1", os: "Debian", arch: "arm64", kernel: "6", container_runtime: "c", addresses: [], taints: [],
    cpu_capacity_millicores: 4000, cpu_requested_millicores: 1000, memory_capacity_bytes: 8 * 2 ** 30, memory_requested_bytes: 2 ** 30, pod_capacity: 110, pod_count: 1, conditions: [], pods: [],
  };
  const seed = (usage: unknown) => (qc: QueryClient) => {
    qc.setQueryData(["clusters", 1, "k8s", "objects", { group: "", version: "v1", resource: "nodes" }, ""], [{ name: "n1", created_at: "2026-01-01T00:00:00Z" }]);
    qc.setQueryData(["clusters", 1, "k8s", "describe", "node", "n1"], node);
    qc.setQueryData(["clusters", 1, "k8s", "usage", "nodes"], usage);
  };

  it("shows what a node uses now next to what pods asked for", () => {
    role = "admin";
    const out = html(<NodesTab clusterId={1} />, seed({ available: true, items: [{ name: "n1", cpu_millicores: 500, memory_bytes: 2 ** 30 }] }));
    expect(out).toContain("CPU in use now: 0.50 cores of 4 cores");
    expect(out).toContain("Memory in use now");
    expect(out).toContain("CPU requested: 1 cores of 4 cores");
  });

  it("says so when the cluster has no metrics-server", () => {
    role = "admin";
    const out = html(<NodesTab clusterId={1} />, seed({ available: false, items: [] }));
    expect(out).toContain("no metrics-server");
    expect(out).not.toContain("in use now");
  });
});
