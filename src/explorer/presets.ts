import type { HelmInstall } from "@/api/types";

/** Charts that run fine on a node cluster, to give first-time Helm users somewhere to start. */
export interface ChartPreset extends HelmInstall {
  title: string;
  blurb: string;
}

export const CHART_PRESETS: ChartPreset[] = [
  {
    title: "Grafana", blurb: "Dashboards for anything you can graph.",
    name: "grafana", chart: "grafana", repo: "https://grafana.github.io/helm-charts",
    namespace: "monitoring", create_namespace: true,
  },
  {
    title: "Prometheus", blurb: "Collects metrics from your nodes and pods.",
    name: "prometheus", chart: "prometheus", repo: "https://prometheus-community.github.io/helm-charts",
    namespace: "monitoring", create_namespace: true,
  },
  {
    title: "cert-manager", blurb: "Automatic TLS certificates.",
    name: "cert-manager", chart: "cert-manager", repo: "https://charts.jetstack.io",
    namespace: "cert-manager", create_namespace: true, values: "crds:\n  enabled: true\n",
  },
  {
    title: "MetalLB", blurb: "Gives LoadBalancer services real IPs on your LAN.",
    name: "metallb", chart: "metallb", repo: "https://metallb.github.io/metallb",
    namespace: "metallb-system", create_namespace: true,
  },
  {
    title: "Argo CD", blurb: "GitOps: deploy from a Git repository.",
    name: "argocd", chart: "argo-cd", repo: "https://argoproj.github.io/argo-helm",
    namespace: "argocd", create_namespace: true,
  },
];

export const SAMPLE_MANIFEST = `# A tiny web server and a service to reach it. Edit freely, or paste your own.
apiVersion: apps/v1
kind: Deployment
metadata:
  name: hello
spec:
  replicas: 2
  selector:
    matchLabels: { app: hello }
  template:
    metadata:
      labels: { app: hello }
    spec:
      containers:
        - name: web
          image: nginx:alpine
          ports:
            - containerPort: 80
---
apiVersion: v1
kind: Service
metadata:
  name: hello
spec:
  type: NodePort
  selector: { app: hello }
  ports:
    - port: 80
`;

export const RELEASE_NAME = /^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/;

/** What is wrong with a Helm install form, or null when it can be sent. */
export function chartProblem(c: HelmInstall): string | null {
  if (!RELEASE_NAME.test(c.name.trim())) return "Release name: lowercase letters, digits and dashes.";
  if (!c.chart.trim()) return "Chart name is required.";
  const direct = /^(oci|https?):\/\//.test(c.chart.trim());
  if (!direct && !/^https?:\/\/\S+$/.test((c.repo ?? "").trim())) return "Repository must be an http(s) URL.";
  return null;
}
