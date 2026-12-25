import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Cluster, KubePod, KubeService, KubeWorkload, PiNode } from "@/api/types";
import ClusterDeploy from "./ClusterDeploy";
import { PROJECTS } from "./catalog";

const dns = { data: undefined as unknown, isError: false };
vi.mock("@/discovery/hooks", () => ({ useDnsSd: () => dns }));
vi.mock("@/auth/AuthContext", () => ({ useAuth: () => ({ can: () => true }) }));

const state = { workloads: [] as KubeWorkload[], pods: [] as KubePod[], services: [] as KubeService[], all: null as null | { data?: KubeService[]; isPending?: boolean; isError?: boolean } };
vi.mock("@/explorer/hooks", () => ({
  useWorkloads: () => ({ data: state.workloads, isPending: false, isError: false }),
  usePods: () => ({ data: state.pods }),
  useKubeServices: (_id: number, ns: string) => (ns === "" && state.all ? state.all : { data: state.services }),
  useApplyManifest: () => ({ mutate: () => {}, isPending: false, isSuccess: false, error: null, reset: () => {} }),
  useRemoveProjectNamespace: () => ({ mutate: () => {}, isPending: false, error: null }),
}));

const project = PROJECTS.find((p) => p.id === "web-db-lb")!;
const cluster = { id: 1, name: "lab" } as unknown as Cluster;
const members = [{ id: 1, name: "n1", ip_address: "10.0.0.1" }] as unknown as PiNode[];
const wl = (name: string): KubeWorkload => ({ kind: "Deployment", name, namespace: "pi-web-db-lb", ready: 1, desired: 1, images: [], created_at: "" });
const pod = (name: string, phase: string): KubePod => ({ name, namespace: "pi-web-db-lb", phase, status: phase, ready: "1/1", restarts: 0, node_name: "n1", pod_ip: "", containers: [], created_at: "" });
const svc = { name: "wordpress", namespace: "pi-web-db-lb", type: "LoadBalancer", cluster_ip: "10.1.1.1", external_ips: ["10.0.0.1"], ports: ["8082:30000/TCP"] } as unknown as KubeService;
const html = () => renderToString(<MemoryRouter><ClusterDeploy project={project} comps={[{ role: "web server" }, { role: "database" }] as never} cluster={cluster} members={members} /></MemoryRouter>).split("<!-- -->").join("");

describe("ClusterDeploy WordPress setup", () => {
  beforeEach(() => {
    state.workloads = [wl("mariadb"), wl("wordpress")];
    state.services = [svc];
    state.pods = [pod("mariadb-a", "Running"), pod("wordpress-a", "Running")];
  });

  it("asks the owner to finish the setup when no setup job exists", () => {
    const out = html();
    expect(out).toContain("Finish the WordPress setup yourself");
    expect(out).toContain("Open the site and finish WordPress setup");
  });
  it("after a reload, once the job has succeeded, says the password was shown once instead", () => {
    state.pods.push(pod("wordpress-setup-x", "Succeeded"));
    const out = html();
    expect(out).toContain("already set up");
    expect(out).toContain("build again");
    expect(out).not.toContain("Finish the WordPress setup yourself");
    expect(out).toContain("Open the site");
    expect(out).not.toContain("finish WordPress setup");
  });
  it("keeps the warning and says so when the job did not succeed", () => {
    state.pods.push(pod("wordpress-setup-x", "Failed"));
    const out = html();
    expect(out).toContain("did not succeed");
    expect(out).toContain("Finish the WordPress setup yourself");
  });
  it("keeps the warning while the job is still running", () => {
    state.pods.push(pod("wordpress-setup-x", "Running"));
    expect(html()).toContain("Finish the WordPress setup yourself");
  });
});

describe("ClusterDeploy Pi-hole form", () => {
  it("shows the DNS port form with 5300 and no port 53 warning, even before the fleet DNS status is known", () => {
    state.workloads = [];
    state.pods = [];
    state.services = [];
    const piholeProject = PROJECTS.find((p) => p.id === "pihole")!;
    const out = renderToString(<MemoryRouter><ClusterDeploy project={piholeProject} comps={[{ role: "DNS server" }] as never} cluster={cluster} members={members} /></MemoryRouter>);
    expect(out).toContain("DNS port");
    expect(out).toContain('value="5300"');
    expect(out).not.toContain("Port 53 is opened");
  });
});

describe("ClusterDeploy ports", () => {
  const form = (id: string, comps: unknown[]) => {
    const p = PROJECTS.find((x) => x.id === id)!;
    return renderToString(<MemoryRouter><ClusterDeploy project={p} comps={comps as never} cluster={cluster} members={members} /></MemoryRouter>).split("<!-- -->").join("");
  };
  const other = (name: string, namespace: string, port: number) => ({ name, namespace, type: "LoadBalancer", cluster_ip: "10.1.1.9", external_ips: [], ports: [`${port}:30001/TCP`], created_at: "" }) as KubeService;
  beforeEach(() => {
    state.workloads = [];
    state.pods = [];
    state.services = [];
    state.all = null;
  });

  it("starts every project's form from its own defaults, with nothing to fix", () => {
    for (const [id, comps] of [["pihole", [{ role: "DNS server" }]], ["monitoring", [{ role: "monitoring" }]], ["web-db-lb", [{ role: "web server" }, { role: "database" }]]] as const) {
      const out = form(id, [...comps]);
      expect(out, id).not.toContain('<ul role="alert"');
    }
  });

  it("starts Pi-hole's admin page on 8081 and the web and database project on 8082", () => {
    expect(form("pihole", [{ role: "DNS server" }])).toContain('value="8081"');
    expect(form("web-db-lb", [{ role: "web server" }, { role: "database" }])).toContain('value="8082"');
  });

  it("names the service of another project that already has the port, and not the project's own", () => {
    state.services = [other("grafana", "pi-monitoring", 8082)];
    const out = form("web-db-lb", [{ role: "web server" }, { role: "database" }]);
    expect(out).toContain("already used by the service grafana in pi-monitoring");
    state.services = [other("wordpress", "pi-web-db-lb", 8082)];
    expect(form("web-db-lb", [{ role: "web server" }, { role: "database" }])).not.toContain("already used by the service");
  });

  it("holds Build while the cluster's services load, and says when they cannot be read", () => {
    const web = () => form("web-db-lb", [{ role: "web server" }, { role: "database" }]);
    state.all = { isPending: true };
    expect(web()).toMatch(/<button[^>]*disabled=""[^>]*>Build it on/);
    state.all = { isError: true };
    const out = web();
    expect(out).toContain("couldn&#x27;t check for port clashes");
    expect(out).not.toMatch(/<button[^>]*disabled=""[^>]*>Build it on/);
  });
});
