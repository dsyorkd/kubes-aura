import type { PiNode } from "@/api/types";

export type Level = "starter" | "intermediate" | "advanced";

export type IconName = "kubernetes" | "shield" | "led" | "database" | "balancer" | "failover" | "monitoring" | "git" | "files" | "mesh";

/** One thing a project needs a node for, e.g. "database". */
export interface Component {
  role: string;
  blurb: string;
  /** Minimum RAM in GB; 0 means any node. */
  minMemoryGB: number;
}

/** One tier of an architecture: a role and how many nodes run it. */
export interface Tier {
  role: string;
  count: number;
}

/** A way to arrange a project, drawn as a diagram. Tiers run from the front (what users reach) to the back. */
export interface Layout {
  id: string;
  title: string;
  blurb: string;
  tiers: Tier[];
}

/** Nodes a layout needs in total. */
export const layoutSize = (l: Layout) => l.tiers.reduce((n, t) => n + t.count, 0);

export interface Project {
  id: string;
  title: string;
  blurb: string;
  level: Level;
  icon: IconName;
  /** Rough time to finish, in minutes. */
  minutes: number;
  /** One thing the project teaches, shown on the card. */
  learn: string;
  components: Component[];
  /** Layouts shown as diagrams on the project's page. */
  layouts?: Layout[];
  /** Can be built onto a Kubernetes cluster from the placement picker. */
  k8sDeploy?: boolean;
  /** Can be built onto separate nodes from the placement picker. */
  nodeDeploy?: boolean;
  /** Route of the guided build, or undefined while the project is only planned. */
  path?: string;
}

/**
 * The catalog is data, so a new project is an entry here plus its guide. Only
 * projects with a `path` can be started today; the rest show what they will need.
 */
export const PROJECTS: Project[] = [
  {
    id: "kubernetes",
    icon: "kubernetes",
    minutes: 15,
    learn: "How Kubernetes schedules work across several computers",
    title: "Your first Kubernetes cluster",
    blurb: "Choose a layout, pick your nodes, and watch Kubernetes install across them.",
    level: "starter",
    components: [{ role: "control plane", blurb: "Runs Kubernetes", minMemoryGB: 1 }],
    path: "/projects/kubernetes",
  },
  {
    id: "pihole",
    k8sDeploy: true,
    layouts: [
      { id: "single", title: "One DNS server", blurb: "The simplest setup: one node answers every DNS question on your network.", tiers: [{ role: "DNS server", count: 1 }] },
      { id: "pair", title: "Primary and backup", blurb: "A second node takes over when the first is down, so the internet never seems broken.", tiers: [{ role: "DNS server", count: 2 }] },
    ],
    icon: "shield",
    minutes: 20,
    learn: "How DNS works and how filtering at the network level protects every device",
    title: "Pi-hole network ad blocker",
    blurb: "Block ads and trackers for every device on your network by making one node your DNS server.",
    level: "starter",
    components: [{ role: "DNS server", blurb: "Answers DNS and filters it", minMemoryGB: 1 }],
    path: "/projects/pihole",
  },
  {
    id: "gpio-station",
    icon: "led",
    minutes: 15,
    learn: "Reading and driving hardware pins from software",
    title: "Blink an LED",
    blurb: "Wire an LED to a node and switch it on and off from your browser. Your first taste of hardware control.",
    level: "starter",
    components: [{ role: "GPIO node", blurb: "Has the wiring attached", minMemoryGB: 1 }],
    path: "/projects/led",
  },
  {
    id: "web-db",
    k8sDeploy: true,
    nodeDeploy: true,
    layouts: [
      { id: "two", title: "Two nodes", blurb: "One web server in front, one database behind it.", tiers: [{ role: "web server", count: 1 }, { role: "database", count: 1 }] },
      { id: "three", title: "Two web servers", blurb: "Two copies of the site share one database. A first look at scaling out.", tiers: [{ role: "web server", count: 2 }, { role: "database", count: 1 }] },
    ],
    icon: "database",
    minutes: 30,
    learn: "How services find each other and share data across machines",
    title: "Web server + database",
    blurb: "Put a database on one node and a web app on another, and watch them talk across your network.",
    level: "intermediate",
    components: [
      { role: "database", blurb: "Stores the data", minMemoryGB: 2 },
      { role: "web server", blurb: "Serves the site", minMemoryGB: 1 },
    ],
  },
  {
    id: "web-db-lb",
    k8sDeploy: true,
    nodeDeploy: true,
    layouts: [
      { id: "four", title: "Classic three-tier", blurb: "A load balancer spreads visitors over two web servers that share a database.", tiers: [{ role: "load balancer", count: 1 }, { role: "web server", count: 2 }, { role: "database", count: 1 }] },
      { id: "five", title: "With a database replica", blurb: "Adds a second database that copies the first, so losing one node loses no data.", tiers: [{ role: "load balancer", count: 1 }, { role: "web server", count: 2 }, { role: "database", count: 2 }] },
    ],
    icon: "balancer",
    minutes: 60,
    learn: "Redundancy, load balancing and what a single point of failure costs",
    title: "Web + database + load balancer",
    blurb: "Add a load balancer in front of two web servers, then pull a plug and see what survives.",
    level: "advanced",
    components: [
      { role: "database", blurb: "Stores the data", minMemoryGB: 2 },
      { role: "web server", blurb: "Serves the site", minMemoryGB: 1 },
      { role: "web server", blurb: "A second copy for redundancy", minMemoryGB: 1 },
      { role: "load balancer", blurb: "Spreads the traffic", minMemoryGB: 1 },
    ],
  },
  {
    id: "failover-lab",
    layouts: [
      { id: "three", title: "Three-node lab", blurb: "One control plane and two workers: unplug one worker and watch the other take over.", tiers: [{ role: "control plane", count: 1 }, { role: "worker", count: 2 }] },
      { id: "four", title: "Four-node lab", blurb: "Three workers give the scheduler more room, so you can see how it rebalances.", tiers: [{ role: "control plane", count: 1 }, { role: "worker", count: 3 }] },
    ],
    icon: "failover",
    minutes: 45,
    learn: "How a cluster detects a failed node and moves work away from it",
    title: "Kubernetes failover lab",
    blurb: "Run a three-node cluster, unplug a node, and watch workloads move and the cluster report degraded.",
    level: "advanced",
    components: [
      { role: "control plane", blurb: "Runs Kubernetes", minMemoryGB: 2 },
      { role: "worker", blurb: "Runs workloads", minMemoryGB: 1 },
      { role: "worker", blurb: "A second one to fail over to", minMemoryGB: 1 },
    ],
    path: "/projects/failover-lab",
  },
  {
    id: "istio-networking",
    icon: "mesh",
    minutes: 90,
    learn: "How a service mesh controls traffic in and out of a cluster with ingress and egress policies",
    title: "Advanced networking with Istio",
    blurb: "Put Istio on Kubernetes, then decide who may reach your app and which outside hosts it may call.",
    level: "advanced",
    components: [
      { role: "control plane", blurb: "Runs Kubernetes and Istio's brain", minMemoryGB: 2 },
      { role: "worker", blurb: "Runs the app and the ingress gateway", minMemoryGB: 2 },
      { role: "worker", blurb: "Runs the egress gateway and a second copy of the app", minMemoryGB: 1 },
    ],
    path: "/projects/istio",
  },
  {
    id: "monitoring",
    k8sDeploy: true,
    nodeDeploy: true,
    layouts: [
      { id: "two", title: "Two nodes", blurb: "Prometheus collects, Grafana draws, each on its own node.", tiers: [{ role: "dashboards", count: 1 }, { role: "metrics store", count: 1 }] },
      { id: "one", title: "All on one node", blurb: "Both on a single node with 4 GB or more: the easiest way to start.", tiers: [{ role: "dashboards and metrics", count: 1 }] },
    ],
    icon: "monitoring",
    minutes: 40,
    learn: "Collecting metrics over time and reading them on a dashboard",
    title: "Home dashboard (Prometheus + Grafana)",
    blurb: "Graph the temperature, load and memory of every node in your fleet.",
    level: "intermediate",
    components: [
      { role: "metrics store", blurb: "Prometheus keeps the history", minMemoryGB: 2 },
      { role: "dashboards", blurb: "Grafana draws the graphs", minMemoryGB: 1 },
    ],
  },
  {
    id: "git-ci",
    layouts: [
      { id: "two", title: "Git plus one runner", blurb: "One node hosts repositories, another runs your builds.", tiers: [{ role: "git server", count: 1 }, { role: "build runner", count: 1 }] },
      { id: "three", title: "Two runners", blurb: "Two runners build in parallel, so a big push doesn't queue.", tiers: [{ role: "git server", count: 1 }, { role: "build runner", count: 2 }] },
    ],
    icon: "git",
    minutes: 45,
    learn: "Continuous integration: every push builds and tests itself",
    title: "Self-hosted Git and CI runner",
    blurb: "Host your own repositories and run builds on a second node.",
    level: "intermediate",
    components: [
      { role: "git server", blurb: "Holds your repositories", minMemoryGB: 2 },
      { role: "build runner", blurb: "Runs your CI jobs", minMemoryGB: 2 },
    ],
    path: "/projects/git",
  },
  {
    id: "file-server",
    layouts: [
      { id: "one", title: "One file server", blurb: "A node with a disk attached shares it with the whole house.", tiers: [{ role: "file server", count: 1 }] },
      { id: "two", title: "With a backup node", blurb: "A second node keeps a copy of everything, in case the disk dies.", tiers: [{ role: "file server", count: 1 }, { role: "backup", count: 1 }] },
    ],
    icon: "files",
    minutes: 20,
    learn: "Network storage, shares and permissions",
    title: "Media and file server",
    blurb: "Share files and stream media around the house from a node with a disk attached.",
    level: "starter",
    components: [{ role: "file server", blurb: "Serves files over the network", minMemoryGB: 2 }],
    path: "/projects/file-server",
  },
];

/** Nodes that could take on a component: registered and not broken. */
export const usableNodes = (nodes: PiNode[]) => nodes.filter((n) => n.status !== "failed" && n.status !== "unknown");

/** The parts of a layout as components, taking RAM needs from the project's own parts of the same role (1 GB if none). */
export function layoutComponents(project: Project, layout: Layout): Component[] {
  return layout.tiers.flatMap((t) => {
    const base = project.components.find((c) => c.role === t.role);
    return Array.from({ length: t.count }, () => ({ role: t.role, blurb: base?.blurb ?? "", minMemoryGB: base?.minMemoryGB ?? 1 }));
  });
}

/** Most copies of one part a custom layout may ask for. The build itself says when a combination cannot be built. */
export const MAX_PER_ROLE = 4;

/** Projects whose layout can be rearranged: built from parts that can be added or removed one at a time. */
export const canCustomize = (p: Project) => !p.path && p.id !== "monitoring" && !!p.layouts?.length && !!(p.k8sDeploy || p.nodeDeploy);

/** The parts a custom layout may use, front to back, in the order the project's own layouts list them. */
export function customRoles(p: Project): string[] {
  const roles: string[] = [];
  for (const l of p.layouts ?? []) for (const t of l.tiers) if (!roles.includes(t.role)) roles.push(t.role);
  return roles;
}

/**
 * How many of a part the build can make, for the projects whose layout can be rearranged. The web and database
 * builds, on nodes and on a cluster alike, take one or two databases (two means a primary and a replica), any number
 * of web servers and at most one load balancer. The editor never offers a count outside these, and
 * `layoutProblem` says why a layout outside them cannot be built.
 */
export function roleLimits(_p: Project, role: string): { min: number; max: number } {
  switch (role) {
    case "database": return { min: 1, max: 2 };
    case "load balancer": return { min: 0, max: 1 };
    default: return { min: role === "web server" ? 1 : 0, max: MAX_PER_ROLE };
  }
}

/** Why a layout cannot be built, in plain words, or undefined when it can. The same check guards nodes and clusters. */
export function layoutProblem(p: Project, tiers: Tier[]): string | undefined {
  if (!canCustomize(p)) return undefined;
  const total = tiers.reduce((n, t) => n + t.count, 0);
  if (total === 0) return "Add at least one part.";
  for (const role of customRoles(p)) {
    const n = tiers.find((t) => t.role === role)?.count ?? 0;
    const { min, max } = roleLimits(p, role);
    if (n > max) return role === "database" ? "Use one database, or two for a primary and a replica." : `Use at most ${max} ${role}${max === 1 ? "" : "s"}.`;
    if (n < min) return role === "database" ? "This layout has no database." : `This layout has no ${role}.`;
  }
  return undefined;
}

/** A layout with `role` set to `count` parts (0 to MAX_PER_ROLE), keeping the others and the order of the project's roles. */
export function withCount(p: Project, tiers: Tier[], role: string, count: number): Tier[] {
  const n = Math.min(roleLimits(p, role).max, Math.max(0, Math.round(count)));
  return customRoles(p)
    .map((r) => ({ role: r, count: r === role ? n : tiers.find((t) => t.role === r)?.count ?? 0 }))
    .filter((t) => t.count > 0);
}

/** The layout a person made by rearranging `from`, as an ordinary layout the placement and build already understand. */
export function customLayout(from: Layout, tiers: Tier[]): Layout {
  return { id: "custom", title: "Your own layout", blurb: `Starts from "${from.title}", changed by you.`, tiers };
}
