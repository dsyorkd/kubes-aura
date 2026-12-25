import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Cluster, KubePod, KubeService, KubeWorkload, PiNode } from "@/api/types";
import FailoverProject from "./FailoverProject";

vi.mock("@/auth/AuthContext", () => ({ useAuth: () => ({ can: () => true }) }));

const state = { clusters: [] as Cluster[], nodes: [] as PiNode[], workloads: [] as KubeWorkload[], pods: [] as KubePod[], services: [] as KubeService[], all: null as null | { data?: KubeService[]; isPending?: boolean; isError?: boolean } };
vi.mock("@/api/hooks", () => ({
  useClusters: () => ({ data: { clusters: state.clusters }, isLoading: false }),
  useNodes: () => ({ data: { nodes: state.nodes }, isLoading: false }),
}));
vi.mock("@/explorer/hooks", () => ({
  useWorkloads: () => ({ data: state.workloads, isPending: false, isError: false }),
  usePods: () => ({ data: state.pods }),
  useKubeServices: (_id: number, ns: string) => (ns === "" && state.all ? state.all : { data: state.services }),
  useApplyManifest: () => ({ mutate: () => {}, isPending: false, isSuccess: false, error: null, reset: () => {} }),
  useRemoveProjectNamespace: () => ({ mutate: () => {}, isPending: false, error: null }),
}));

const node = (id: number, name: string, status = "ready", role = "worker") => ({ id, name, node_name: name, ip_address: `10.0.0.${id}`, cluster_id: 1, status, role }) as unknown as PiNode;
const pod = (name: string, node_name: string): KubePod => ({ name, namespace: "pi-failover-lab", phase: "Running", status: "Running", ready: "1/1", restarts: 0, node_name, pod_ip: "", containers: [], created_at: "" });
const html = () => renderToString(<MemoryRouter><FailoverProject /></MemoryRouter>);

describe("FailoverProject", () => {
  beforeEach(() => {
    state.clusters = [];
    state.nodes = [node(1, "pi-a", "ready", "master"), node(2, "pi-b"), node(3, "pi-c")];
    state.workloads = [];
    state.pods = [];
    state.services = [];
    state.all = null;
  });

  it("sends the person to build a cluster first when none is running", () => {
    const out = html();
    expect(out).toContain("First, a cluster with at least three nodes");
    expect(out).toContain("/projects/kubernetes");
  });
  it("offers to start the demo on a running cluster that has nothing deployed", () => {
    state.clusters = [{ id: 1, name: "lab", status: "active" } as Cluster];
    const out = html();
    expect(out).toContain("Start the demo");
    expect(out).toContain("traefik/whoami");
  });
  it("does not offer to start on a cluster with no worker, and says why", () => {
    state.clusters = [{ id: 1, name: "lab", status: "active" } as Cluster];
    state.nodes = [node(1, "pi-a", "ready", "master")];
    const out = html();
    expect(out).toContain("There is no worker to unplug");
    expect(out).not.toContain("Start the demo");
    state.nodes = [node(1, "pi-a", "ready", "master"), node(2, "pi-b", "ready", "master")];
    expect(html()).toContain("only control plane servers");
  });
  it("names the worker to unplug and keeps the link on a server", () => {
    state.clusters = [{ id: 1, name: "lab", status: "active" } as Cluster];
    state.workloads = [{ kind: "Deployment", name: "whoami", namespace: "pi-failover-lab", ready: 3, desired: 3, images: [], created_at: "" }];
    state.pods = [pod("whoami-1", "pi-a")];
    state.services = [{ name: "whoami", namespace: "pi-failover-lab", type: "LoadBalancer", cluster_ip: "10.1.1.1", external_ips: ["10.0.0.3"], ports: ["8088:30000/TCP"] } as never];
    const out = html();
    expect(out).toContain('href="http://10.0.0.1:8088/"');
    expect(out).not.toContain("10.0.0.3:8088");
    expect(out).toMatch(/Unplug the power or network cable of <strong>pi-b<\/strong>/);
  });
  it("shows each node with its copies and which node is not ready", () => {
    state.clusters = [{ id: 1, name: "lab", status: "degraded" } as Cluster];
    state.nodes = [node(1, "pi-a", "ready", "master"), node(2, "pi-b", "failed"), node(3, "pi-c")];
    state.workloads = [{ kind: "Deployment", name: "whoami", namespace: "pi-failover-lab", ready: 2, desired: 3, images: [], created_at: "" }];
    state.pods = [pod("whoami-1", "pi-a"), pod("whoami-2", "pi-b"), pod("whoami-3", "pi-c")];
    const out = html();
    expect(out).toContain("pi-b is not ready");
    expect(out).toContain("whoami-2");
    expect(out).toContain("The experiment");
  });
  it("refuses a port another project's service already has, and names it", () => {
    state.clusters = [{ id: 1, name: "lab", status: "active" } as Cluster];
    state.all = { data: [{ name: "grafana", namespace: "pi-monitoring", type: "LoadBalancer", cluster_ip: "", external_ips: [], ports: ["8088:30000/TCP"] } as never] };
    expect(html()).toContain("already used by the service grafana in pi-monitoring");
  });
  it("holds Start while the cluster's services load, and says when they cannot be read", () => {
    state.clusters = [{ id: 1, name: "lab", status: "active" } as Cluster];
    state.all = { isPending: true };
    expect(html()).toMatch(/<button[^>]*disabled=""[^>]*>Start the demo/);
    state.all = { isError: true };
    const out = html();
    expect(out).toContain("couldn&#x27;t check for port clashes");
    expect(out).not.toMatch(/<button[^>]*disabled=""[^>]*>Start the demo/);
  });
});
