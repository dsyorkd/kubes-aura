/**
 * Pure logic for the Istio networking project: the choices a user makes, the
 * problems with them, and the commands and manifests they produce. Nothing here
 * touches the network, so every output can be tested and shown before it is run.
 */

export type IngressMode = "open" | "read-only" | "lan";
export type EgressMode = "allow-any" | "registry-only" | "via-gateway";

export interface IstioConfig {
  ingress: IngressMode;
  egress: EgressMode;
  /** Require mTLS between every pair of workloads in the app namespace. */
  strictMtls: boolean;
  /** Hosts the mesh may call out to when egress is restricted. */
  allowedHosts: string[];
  /** Address range allowed to reach the gateway when ingress is "lan". */
  lanCidr: string;
}

export interface IstioPreset {
  id: string;
  title: string;
  blurb: string;
  badge?: string;
  config: IstioConfig;
}

export const NAMESPACE = "shop";
export const PRESETS: IstioPreset[] = [
  {
    id: "open",
    title: "Open mesh",
    blurb: "Istio installed, nothing locked. The baseline to compare against: every call in and out just works.",
    badge: "Start here",
    config: { ingress: "open", egress: "allow-any", strictMtls: false, allowedHosts: [], lanCidr: "192.168.0.0/16" },
  },
  {
    id: "locked-egress",
    title: "Locked-down egress",
    blurb: "Anyone can reach the app, but pods may only call the outside hosts you list. Everything else is blocked.",
    badge: "Popular",
    config: { ingress: "open", egress: "registry-only", strictMtls: true, allowedHosts: ["example.com"], lanCidr: "192.168.0.0/16" },
  },
  {
    id: "read-only",
    title: "Read-only front door",
    blurb: "Visitors may only read (GET). Writes are refused at the gateway before they reach your app.",
    config: { ingress: "read-only", egress: "registry-only", strictMtls: true, allowedHosts: ["example.com"], lanCidr: "192.168.0.0/16" },
  },
  {
    id: "zero-trust",
    title: "Zero-trust homelab",
    blurb: "Only your LAN can reach the gateway, mTLS everywhere, and outbound calls must leave through a single egress gateway.",
    badge: "Hardest",
    config: { ingress: "lan", egress: "via-gateway", strictMtls: true, allowedHosts: ["example.com"], lanCidr: "192.168.0.0/16" },
  },
];

export const DEFAULT_CONFIG = PRESETS[1].config;

const HOST = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const CIDR = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/;

export const isHost = (h: string) => HOST.test(h);
export function isCidr(c: string): boolean {
  const m = CIDR.exec(c);
  return !!m && m.slice(1, 5).every((o) => Number(o) <= 255) && Number(m[5]) <= 32;
}

/** Splits free text on commas, spaces and newlines, lowercases, and drops repeats. */
export const parseHosts = (text: string): string[] =>
  [...new Set(text.split(/[\s,]+/).map((h) => h.trim().toLowerCase()).filter(Boolean))];

/** Plain-words problems with a config; empty means its commands are safe to show. */
export function problems(c: IstioConfig): string[] {
  const out: string[] = [];
  if (c.egress !== "allow-any") {
    if (c.allowedHosts.length === 0) out.push("List at least one outside host the apps may call, such as example.com.");
    const bad = c.allowedHosts.filter((h) => !isHost(h));
    if (bad.length) out.push(`Not a valid host name: ${bad.join(", ")}.`);
  }
  if (c.ingress === "lan" && !isCidr(c.lanCidr)) out.push("The LAN range must look like 192.168.1.0/24.");
  return out;
}

/** The mesh features a config turns on, for the summary and the diagram. */
export const needsEgressGateway = (c: IstioConfig) => c.egress === "via-gateway";

export function installCommand(c: IstioConfig): string {
  const flags = [
    "--set profile=default",
    // Istiod asks for 2 GB by default, which a node cannot spare.
    "--set components.pilot.k8s.resources.requests.cpu=100m",
    "--set components.pilot.k8s.resources.requests.memory=256Mi",
  ];
  if (c.egress !== "allow-any") flags.push("--set meshConfig.outboundTrafficPolicy.mode=REGISTRY_ONLY");
  if (needsEgressGateway(c)) {
    flags.push("--set components.egressGateways[0].name=istio-egressgateway", "--set components.egressGateways[0].enabled=true");
  }
  return `istioctl install -y \\\n  ${flags.join(" \\\n  ")}`;
}

export const DOWNLOAD_COMMAND = `curl -L https://istio.io/downloadIstio | sh -
# then put istioctl on your PATH (the installer prints the exact line)`;

export const APP_MANIFEST = `apiVersion: v1
kind: Namespace
metadata:
  name: ${NAMESPACE}
  labels:
    istio-injection: enabled
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
  namespace: ${NAMESPACE}
spec:
  replicas: 2
  selector:
    matchLabels: {app: web}
  template:
    metadata:
      labels: {app: web}
    spec:
      containers:
        - name: web
          image: hashicorp/http-echo:1.0
          args: ["-listen=:8080", "-text=hello from the mesh"]
          ports: [{containerPort: 8080}]
---
apiVersion: v1
kind: Service
metadata:
  name: web
  namespace: ${NAMESPACE}
spec:
  selector: {app: web}
  ports: [{name: http, port: 80, targetPort: 8080}]
---
# A pod to make outbound calls from, so we can test egress rules.
apiVersion: apps/v1
kind: Deployment
metadata:
  name: client
  namespace: ${NAMESPACE}
spec:
  replicas: 1
  selector:
    matchLabels: {app: client}
  template:
    metadata:
      labels: {app: client}
    spec:
      containers:
        - name: client
          image: curlimages/curl:8.10.1
          command: ["sleep", "infinity"]
`;

export const EXPOSE_GATEWAY_COMMAND = `# K3s already uses ports 80 and 443 for its own web server, so open the gateway on a high port instead.
kubectl -n istio-system patch svc istio-ingressgateway \\
  -p '{"spec":{"type":"NodePort","externalTrafficPolicy":"Local"}}'
kubectl -n istio-system get svc istio-ingressgateway \\
  -o jsonpath='{.spec.ports[?(@.name=="http2")].nodePort}'`;

/** Routes outside traffic to the app: the gateway listens, the virtual service says where to send it. */
export const ROUTING_MANIFEST = `apiVersion: networking.istio.io/v1
kind: Gateway
metadata:
  name: web-gateway
  namespace: ${NAMESPACE}
spec:
  selector:
    istio: ingressgateway
  servers:
    - port: {number: 80, name: http, protocol: HTTP}
      hosts: ["*"]
---
apiVersion: networking.istio.io/v1
kind: VirtualService
metadata:
  name: web
  namespace: ${NAMESPACE}
spec:
  hosts: ["*"]
  gateways: [web-gateway]
  http:
    - route:
        - destination: {host: web, port: {number: 80}}
`;

/** Ingress rules: who and what may come through the front door, and who may reach the app behind it. */
export function ingressManifest(c: IstioConfig): string {
  const docs: string[] = [];
  if (c.ingress !== "open") {
    const rule = c.ingress === "read-only"
      ? `    - to:
        - operation: {methods: ["GET", "HEAD"]}`
      : `    - from:
        - source: {ipBlocks: ["${c.lanCidr}"]}`;
    docs.push(`# Anything not matched by an ALLOW rule is denied at the gateway.
apiVersion: security.istio.io/v1
kind: AuthorizationPolicy
metadata:
  name: gateway-front-door
  namespace: istio-system
spec:
  selector:
    matchLabels: {istio: ingressgateway}
  action: ALLOW
  rules:
${rule}`);
  }
  if (c.strictMtls) {
    docs.push(`apiVersion: security.istio.io/v1
kind: PeerAuthentication
metadata:
  name: default
  namespace: ${NAMESPACE}
spec:
  mtls: {mode: STRICT}`);
    docs.push(`# The app only accepts calls that come from the ingress gateway's identity.
apiVersion: security.istio.io/v1
kind: AuthorizationPolicy
metadata:
  name: web-only-from-gateway
  namespace: ${NAMESPACE}
spec:
  selector:
    matchLabels: {app: web}
  action: ALLOW
  rules:
    - from:
        - source:
            principals: ["cluster.local/ns/istio-system/sa/istio-ingressgateway-service-account"]`);
  }
  return docs.length ? docs.join("\n---\n") + "\n" : "# Nothing to apply: this preset leaves ingress open.\n";
}

/** Egress rules: which outside hosts the mesh may call, and the route they take. */
export function egressManifest(c: IstioConfig): string {
  if (c.egress === "allow-any") return "# Nothing to apply: this preset lets pods call any outside host.\n";
  const docs = c.allowedHosts.map((h) => `apiVersion: networking.istio.io/v1
kind: ServiceEntry
metadata:
  name: ${h.replace(/\./g, "-")}
  namespace: ${NAMESPACE}
spec:
  hosts: ["${h}"]
  ports: [{number: 80, name: http, protocol: HTTP}]
  resolution: DNS
  location: MESH_EXTERNAL`);
  if (needsEgressGateway(c)) {
    docs.push(`apiVersion: networking.istio.io/v1
kind: Gateway
metadata:
  name: egress-gateway
  namespace: ${NAMESPACE}
spec:
  selector:
    istio: egressgateway
  servers:
    - port: {number: 80, name: http, protocol: HTTP}
      hosts: [${c.allowedHosts.map((h) => `"${h}"`).join(", ")}]`);
    docs.push(`apiVersion: networking.istio.io/v1
kind: DestinationRule
metadata:
  name: egress-gateway
  namespace: ${NAMESPACE}
spec:
  host: istio-egressgateway.istio-system.svc.cluster.local
  subsets:
    - name: out`);
    for (const h of c.allowedHosts) {
      docs.push(`# Calls to ${h} first go to the egress gateway, which makes the real call.
apiVersion: networking.istio.io/v1
kind: VirtualService
metadata:
  name: ${h.replace(/\./g, "-")}-via-gateway
  namespace: ${NAMESPACE}
spec:
  hosts: ["${h}"]
  gateways: [mesh, egress-gateway]
  http:
    - match:
        - gateways: [mesh]
          port: 80
      route:
        - destination: {host: istio-egressgateway.istio-system.svc.cluster.local, subset: out, port: {number: 80}}
    - match:
        - gateways: [egress-gateway]
          port: 80
      route:
        - destination: {host: ${h}, port: {number: 80}}`);
    }
  }
  return docs.join("\n---\n") + "\n";
}

/** Public hosts used to test calls; the first one not on the allow list proves a block. */
const PROBE_HOSTS = ["httpbin.org", "neverssl.com"];

export interface Check {
  title: string;
  command: string;
  /** What a working setup shows. */
  expect: string;
}

/** Commands that prove the policies work, each with the result to look for. */
export function checks(c: IstioConfig): Check[] {
  const list: Check[] = [
    {
      title: "The app answers through the gateway",
      command: `curl -s http://<node-ip>:<node-port>/`,
      expect: "hello from the mesh",
    },
  ];
  if (c.ingress === "read-only") {
    list.push({ title: "A write is refused at the gateway", command: `curl -s -o /dev/null -w '%{http_code}' -X POST http://<node-ip>:<node-port>/`, expect: "403" });
  }
  if (c.ingress === "lan") {
    list.push({ title: "A request from outside your LAN range is refused", command: `curl -s -o /dev/null -w '%{http_code}' http://<node-ip>:<node-port>/   # from a device outside ${c.lanCidr}`, expect: "403" });
  }
  const call = (h: string) => `kubectl -n ${NAMESPACE} exec deploy/client -c client -- curl -s -o /dev/null -w '%{http_code}' http://${h}`;
  if (c.egress === "allow-any") {
    list.push({ title: "Pods can call any outside host", command: call(`${PROBE_HOSTS[0]}/get`), expect: "200" });
  } else {
    list.push({ title: `Pods can call ${c.allowedHosts[0]}`, command: call(c.allowedHosts[0] ?? "example.com"), expect: "200" });
    const blocked = PROBE_HOSTS.find((h) => !c.allowedHosts.some((a) => a === h)) ?? PROBE_HOSTS[0];
    list.push({ title: "A host you did not list is blocked", command: call(blocked), expect: "502 (Istio sends unlisted hosts to a black hole)" });
  }
  if (needsEgressGateway(c)) {
    list.push({ title: "The call really left through the egress gateway", command: `kubectl -n istio-system logs deploy/istio-egressgateway --tail=5`, expect: `a log line for ${c.allowedHosts[0] ?? "your host"}` });
  }
  if (c.strictMtls) {
    list.push({
      title: "A pod without a sidecar can't talk to the app",
      command: `kubectl create namespace plain && kubectl -n plain run probe --rm -it --image=curlimages/curl:8.10.1 --restart=Never -- curl -s -m 5 http://web.${NAMESPACE}`,
      expect: "the connection is reset or times out",
    });
  }
  return list;
}

/** One-line description of what a preset changes, for the summary card. */
export function summary(c: IstioConfig): string[] {
  const ingress = { open: "Anyone can reach the app through the gateway.", "read-only": "The gateway lets in reads (GET, HEAD) and refuses writes.", lan: `Only ${c.lanCidr} can reach the gateway.` }[c.ingress];
  const egress = {
    "allow-any": "Pods may call any outside host.",
    "registry-only": `Pods may call only: ${c.allowedHosts.join(", ") || "nothing yet"}.`,
    "via-gateway": `Pods may call only ${c.allowedHosts.join(", ") || "nothing yet"}, and every call leaves through the egress gateway.`,
  }[c.egress];
  return [ingress, egress, c.strictMtls ? "Workloads talk to each other only over mutual TLS." : "Workloads may talk in plain text."];
}

export const CLEANUP_COMMAND = `kubectl delete namespace ${NAMESPACE} plain --ignore-not-found
istioctl uninstall --purge -y
kubectl delete namespace istio-system`;
