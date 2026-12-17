import { describe, expect, it } from "vitest";
import { CHART_PRESETS, chartProblem, SAMPLE_MANIFEST } from "./presets";
import { kubeconfigFilename } from "./hooks";

describe("helm form checks", () => {
  it("accepts every preset", () => {
    for (const p of CHART_PRESETS) expect(chartProblem(p), p.title).toBeNull();
  });
  it("needs a valid release name, a chart, and a repo unless the chart is a URL", () => {
    const ok = { name: "grafana", chart: "grafana", repo: "https://x.io" };
    expect(chartProblem({ ...ok, name: "Bad_Name" })).toMatch(/Release name/);
    expect(chartProblem({ ...ok, chart: " " })).toMatch(/Chart/);
    expect(chartProblem({ ...ok, repo: "" })).toMatch(/Repository/);
    expect(chartProblem({ ...ok, repo: "file:///etc" })).toMatch(/Repository/);
    expect(chartProblem({ name: "redis", chart: "oci://registry-1.docker.io/bitnamicharts/redis" })).toBeNull();
  });
});

describe("samples and names", () => {
  it("ships a sample manifest with a deployment and a service", () => {
    expect(SAMPLE_MANIFEST).toContain("kind: Deployment");
    expect(SAMPLE_MANIFEST).toContain("kind: Service");
  });
  it("makes safe kubeconfig file names", () => {
    expect(kubeconfigFilename("My Lab / Pi 5")).toBe("my-lab-pi-5-kubeconfig.yaml");
    expect(kubeconfigFilename("///")).toBe("cluster-kubeconfig.yaml");
  });
});
