import type { KubePod, KubeService, KubeWorkload } from "@/api/types";

/** Label that marks a namespace a project created; the controller removes only namespaces carrying it. */
export const PROJECT_LABEL = "pi-controller.io/project";

/** What the web + database project needs to know to build its manifests. */
export interface WebDbDeploy {
  /** Project id, which names the namespace. */
  project: string;
  /** Copies of the web server; a Kubernetes Service spreads visitors over them, which is the load balancer. */
  webReplicas: number;
  database: string;
  user: string;
  password: string;
  webPort: number;
  /** Kubernetes node names to pin a part to; leave out to let Kubernetes choose. */
  dbNode?: string;
  webNode?: string;
  /** Add a second database that keeps a live copy of the first. */
  dbReplica?: boolean;
  /** Used between the primary and the replica. */
  replPassword?: string;
  replicaNode?: string;
  /**
   * Password for WordPress's administrator. With it a Job finishes the site's setup as soon as the site answers, so
   * the setup page is never open to whoever finds it first. Left out, the owner has to finish the setup themselves.
   */
  adminPassword?: string;
}

export const namespaceFor = (project: string) => `pi-${project}`;

const DNS_LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
const IDENT = /^[a-z][a-z0-9_]{0,31}$/;

/** Problems with the settings, in plain words; empty means the manifests are safe to build. */
export function deployProblems(d: WebDbDeploy): string[] {
  const out: string[] = [];
  if (!DNS_LABEL.test(namespaceFor(d.project))) out.push("The project name is not a valid namespace.");
  if (!IDENT.test(d.database)) out.push("The database name should be lowercase letters, digits and underscores, starting with a letter.");
  if (!IDENT.test(d.user)) out.push("The database user should be lowercase letters, digits and underscores, starting with a letter.");
  if (!Number.isInteger(d.webPort) || d.webPort < 1 || d.webPort > 65535) out.push("The web port should be a number from 1 to 65535.");
  if (!/^[\x21-\x7e]{8,128}$/.test(d.password)) out.push("The database password should be 8 to 128 printable characters without spaces.");
  if (!Number.isInteger(d.webReplicas) || d.webReplicas < 1 || d.webReplicas > 5) out.push("Run between 1 and 5 web servers.");
  if (d.adminPassword !== undefined && !/^[\x21-\x7e]{8,128}$/.test(d.adminPassword)) out.push("The WordPress administrator password should be 8 to 128 printable characters without spaces.");
  if (d.dbReplica && !/^[\x21-\x7e]{8,128}$/.test(d.replPassword ?? "")) out.push("The replication password should be 8 to 128 printable characters without spaces.");
  for (const n of [d.dbNode, d.webNode, d.replicaNode]) if (n && !DNS_LABEL.test(n.toLowerCase())) out.push(`"${n}" is not a node name Kubernetes can use.`);
  return out;
}

/** A password for the database that avoids characters which look alike. */
export function makePassword(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  const alphabet = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from(random(20), (b) => alphabet[b % alphabet.length]).join("");
}

const WORDPRESS_IMAGE = "wordpress:latest@sha256:02ef7e6591ddaf2d34d17412c4b2119a49097a125739e59ff4cac4c7866e47e8";

/**
 * Finishes WordPress's first-time setup through its own setup form, using PHP from the same image. The login page
 * redirects to the setup page until a site exists, and answers 200 after; a good login redirects into wp-admin. It
 * exits 0 only when the administrator made for this deploy can sign in, 3 when someone else's setup got there first,
 * and 4 when the site never answered. The password comes from the environment, never from the command line.
 */
export const WORDPRESS_SETUP_PHP = String.raw`
$u = getenv("WP_URL"); $p = getenv("WP_ADMIN_PASSWORD"); $user = "admin";
function req($m, $path, $data = null, $cookie = false) {
  global $u;
  $h = "Content-Type: application/x-www-form-urlencoded\r\n" . ($cookie ? "Cookie: wordpress_test_cookie=WP Cookie check\r\n" : "");
  $o = ["http" => ["method" => $m, "follow_location" => 0, "ignore_errors" => true, "timeout" => 30, "header" => $h]];
  if ($data !== null) $o["http"]["content"] = http_build_query($data);
  @file_get_contents($u . $path, false, stream_context_create($o));
  $code = 0; $loc = "";
  foreach (($http_response_header ?? []) as $l) {
    if (preg_match("#^HTTP/\S+ (\d+)#", $l, $x)) $code = (int)$x[1];
    if (stripos($l, "Location:") === 0) $loc = trim(substr($l, 9));
  }
  return [$code, $loc];
}
function mine($user, $p) {
  [$c, $l] = req("POST", "/wp-login.php", ["log" => $user, "pwd" => $p, "wp-submit" => "Log In", "testcookie" => "1"], true);
  return $c >= 300 && $c < 400 && strpos($l, "wp-admin") !== false;
}
for ($i = 0; $i < 300; $i++) {
  [$c] = req("GET", "/wp-login.php");
  if ($c == 200) exit(mine($user, $p) ? 0 : 3);
  if ($c >= 300 && $c < 400) {
    req("POST", "/wp-admin/install.php?step=2", ["weblog_title" => "My site", "user_name" => $user, "admin_password" => $p, "admin_password2" => $p, "admin_email" => "admin@example.com", "blog_public" => "0", "Submit" => "Install WordPress", "language" => ""]);
    [$c2] = req("GET", "/wp-login.php");
    if ($c2 == 200) exit(mine($user, $p) ? 0 : 3);
  }
  sleep(3);
}
exit(4);
`;

/**
 * Added to wp-config.php of a new WordPress site. Without it WordPress stores the address its setup was finished
 * through (the service name, inside the cluster) as the site address, and visitors on the load balancer's address
 * get pages that point at a name their browser cannot reach. The address comes from each request instead.
 */
export const WORDPRESS_ADDRESS_FROM_REQUEST =
  "if (!empty($_SERVER['HTTP_HOST']) && preg_match('/^[A-Za-z0-9.:\\[\\]-]{1,255}$/', $_SERVER['HTTP_HOST'])) { " +
  "$pi_scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http'; " +
  "define('WP_HOME', $pi_scheme . '://' . $_SERVER['HTTP_HOST']); define('WP_SITEURL', WP_HOME); }";

const labels = (app: string, project: string) => ({ app, [PROJECT_LABEL]: project });
const pin = (node?: string) => (node ? { nodeSelector: { "kubernetes.io/hostname": node } } : {});

/**
 * The Kubernetes objects for web + database, as JSON documents (JSON is YAML, so values are escaped for us).
 * Two Deployments, two Services and a volume: the database keeps its data on a volume that outlives its pod,
 * and the web Service of type LoadBalancer spreads visitors over every web pod.
 */
export function webDbObjects(d: WebDbDeploy): object[] {
  const ns = namespaceFor(d.project);
  const meta = (name: string, app = name) => ({ name, namespace: ns, labels: labels(app, d.project) });
  const objects = baseObjects(d, ns, meta);
  const all = d.dbReplica ? [...replicate(objects, d, meta)] : objects;
  return d.adminPassword ? [...all, ...setupObjects(d, meta)] : all;
}

type Meta = (name: string, app?: string) => object;

/** The administrator's password in a secret, and the Job that finishes the site's setup with it. */
function setupObjects(d: WebDbDeploy, meta: Meta): object[] {
  return [
    { apiVersion: "v1", kind: "Secret", metadata: meta("wordpress-admin"), type: "Opaque", stringData: { password: d.adminPassword } },
    {
      apiVersion: "batch/v1", kind: "Job", metadata: meta("wordpress-setup"),
      spec: {
        backoffLimit: 0, activeDeadlineSeconds: 1800,
        template: {
          metadata: { labels: labels("wordpress-setup", d.project) },
          spec: {
            restartPolicy: "Never",
            containers: [{
              name: "setup", image: WORDPRESS_IMAGE, command: ["php", "-r", WORDPRESS_SETUP_PHP],
              env: [
                { name: "WP_URL", value: `http://wordpress:${d.webPort}` },
                { name: "WP_ADMIN_PASSWORD", valueFrom: { secretKeyRef: { name: "wordpress-admin", key: "password" } } },
              ],
              resources: { requests: { memory: "32Mi", cpu: "10m" } },
            }],
          },
        },
      },
    },
  ];
}

export type SetupState = "none" | "running" | "done" | "failed";

/** How the setup Job is doing, read from its pod: done only when it exited 0. */
export function setupState(pods: KubePod[]): SetupState {
  const mine = pods.filter((p) => p.name.startsWith("wordpress-setup-"));
  if (mine.length === 0) return "none";
  if (mine.some((p) => p.phase === "Succeeded")) return "done";
  if (mine.some((p) => p.phase === "Failed")) return "failed";
  return "running";
}

/** Init scripts MariaDB runs on first start. The replica replays the primary's log from its first entry, so it gets the database and users without a dump. */
const PRIMARY_INIT = `docker_process_sql <<EOSQL
CREATE USER 'repl'@'%' IDENTIFIED BY '\${REPL_PASSWORD}';
GRANT REPLICATION SLAVE ON *.* TO 'repl'@'%';
EOSQL
`;
const REPLICA_INIT = `docker_process_sql <<EOSQL
CHANGE MASTER TO MASTER_HOST='mariadb', MASTER_PORT=3306, MASTER_USER='repl', MASTER_PASSWORD='\${REPL_PASSWORD}', MASTER_LOG_FILE='mysql-bin.000001', MASTER_LOG_POS=4;
EOSQL
`;

const replSecret = { name: "REPL_PASSWORD", valueFrom: { secretKeyRef: { name: "db-credentials", key: "repl-password" } } };

/**
 * Turns the single-database objects into a primary and a replica: the primary keeps a log and a replication user,
 * and a second Deployment (named so its pods never share a prefix with the primary's) copies it and refuses writes.
 */
function replicate(objects: object[], d: WebDbDeploy, meta: Meta): object[] {
  const out = (objects as Obj[]).map((o) => {
    if (o.kind === "Secret") return { ...o, stringData: { ...o.stringData, "repl-password": d.replPassword } };
    if (o.kind === "Deployment" && o.metadata.name === "mariadb") {
      const pod = o.spec.template.spec;
      const c = pod.containers[0];
      return {
        ...o,
        spec: { ...o.spec, template: { ...o.spec.template, spec: { ...pod,
          containers: [{ ...c, args: ["--server-id=1", "--log-bin=mysql-bin", "--binlog-format=ROW"], env: [...c.env, replSecret],
            volumeMounts: [...c.volumeMounts, { name: "init", mountPath: "/docker-entrypoint-initdb.d" }] }],
          volumes: [...pod.volumes, { name: "init", configMap: { name: "mariadb-init" } }],
        } } },
      };
    }
    return o;
  });
  const mariadb = out.find((o) => o.kind === "Deployment" && o.metadata.name === "mariadb") as Obj;
  const c = mariadb.spec.template.spec.containers[0];
  const replica = {
    apiVersion: "apps/v1", kind: "Deployment", metadata: meta("dbreplica"),
    spec: {
      replicas: 1, strategy: { type: "Recreate" }, selector: { matchLabels: { app: "dbreplica" } },
      template: {
        metadata: { labels: labels("dbreplica", d.project) },
        spec: {
          ...pin(d.replicaNode),
          containers: [{
            name: "mariadb", image: "mariadb:11@sha256:2b25eed044d8a905fc485627cd479a424b44561ae5f5a39b63cc3e89edbb20d8", ports: [{ containerPort: 3306 }],
            args: ["--server-id=2", "--relay-log=relay-bin", "--read-only=1"],
            env: [{ name: "MARIADB_RANDOM_ROOT_PASSWORD", value: "1" }, replSecret],
            volumeMounts: [{ name: "data", mountPath: "/var/lib/mysql" }, { name: "init", mountPath: "/docker-entrypoint-initdb.d" }],
            readinessProbe: c.readinessProbe, resources: c.resources,
          }],
          volumes: [{ name: "data", persistentVolumeClaim: { claimName: "dbreplica-data" } }, { name: "init", configMap: { name: "dbreplica-init" } }],
        },
      },
    },
  };
  const claim = { apiVersion: "v1", kind: "PersistentVolumeClaim", metadata: meta("dbreplica-data", "dbreplica"), spec: { accessModes: ["ReadWriteOnce"], resources: { requests: { storage: "2Gi" } } } };
  const cm = (name: string, file: string) => ({ apiVersion: "v1", kind: "ConfigMap", metadata: meta(name, name.replace("-init", "")), data: { "10-replication.sh": file } });
  return [...out, cm("mariadb-init", PRIMARY_INIT), cm("dbreplica-init", REPLICA_INIT), claim, replica];
}

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function baseObjects(d: WebDbDeploy, ns: string, meta: Meta): object[] {
  return [
    { apiVersion: "v1", kind: "Namespace", metadata: { name: ns, labels: { [PROJECT_LABEL]: d.project } } },
    { apiVersion: "v1", kind: "Secret", metadata: meta("db-credentials"), type: "Opaque", stringData: { password: d.password } },
    {
      apiVersion: "v1", kind: "PersistentVolumeClaim", metadata: meta("mariadb-data", "mariadb"),
      spec: { accessModes: ["ReadWriteOnce"], resources: { requests: { storage: "2Gi" } } },
    },
    {
      apiVersion: "apps/v1", kind: "Deployment", metadata: meta("mariadb"),
      spec: {
        replicas: 1, strategy: { type: "Recreate" },
        selector: { matchLabels: { app: "mariadb" } },
        template: {
          metadata: { labels: labels("mariadb", d.project) },
          spec: {
            ...pin(d.dbNode),
            containers: [{
              name: "mariadb", image: "mariadb:11@sha256:2b25eed044d8a905fc485627cd479a424b44561ae5f5a39b63cc3e89edbb20d8", ports: [{ containerPort: 3306 }],
              env: [
                { name: "MARIADB_RANDOM_ROOT_PASSWORD", value: "1" },
                { name: "MARIADB_DATABASE", value: d.database },
                { name: "MARIADB_USER", value: d.user },
                { name: "MARIADB_PASSWORD", valueFrom: { secretKeyRef: { name: "db-credentials", key: "password" } } },
              ],
              volumeMounts: [{ name: "data", mountPath: "/var/lib/mysql" }],
              readinessProbe: { tcpSocket: { port: 3306 }, initialDelaySeconds: 10, periodSeconds: 5 },
              resources: { requests: { memory: "256Mi", cpu: "100m" } },
            }],
            volumes: [{ name: "data", persistentVolumeClaim: { claimName: "mariadb-data" } }],
          },
        },
      },
    },
    {
      apiVersion: "v1", kind: "Service", metadata: meta("mariadb"),
      spec: { selector: { app: "mariadb" }, ports: [{ port: 3306, targetPort: 3306 }] },
    },
    {
      apiVersion: "apps/v1", kind: "Deployment", metadata: meta("wordpress"),
      spec: {
        replicas: d.webReplicas,
        selector: { matchLabels: { app: "wordpress" } },
        template: {
          metadata: { labels: labels("wordpress", d.project) },
          spec: {
            ...pin(d.webNode),
            containers: [{
              name: "wordpress", image: WORDPRESS_IMAGE, ports: [{ containerPort: 80 }],
              env: [
                { name: "WORDPRESS_DB_HOST", value: "mariadb:3306" },
                { name: "WORDPRESS_DB_NAME", value: d.database },
                { name: "WORDPRESS_DB_USER", value: d.user },
                { name: "WORDPRESS_CONFIG_EXTRA", value: WORDPRESS_ADDRESS_FROM_REQUEST },
                { name: "WORDPRESS_DB_PASSWORD", valueFrom: { secretKeyRef: { name: "db-credentials", key: "password" } } },
              ],
              readinessProbe: { tcpSocket: { port: 80 }, initialDelaySeconds: 10, periodSeconds: 5 },
              resources: { requests: { memory: "128Mi", cpu: "100m" } },
            }],
          },
        },
      },
    },
    {
      apiVersion: "v1", kind: "Service", metadata: meta("wordpress"),
      spec: { type: "LoadBalancer", selector: { app: "wordpress" }, ports: [{ port: d.webPort, targetPort: 80 }] },
    },
  ];
}

/** The manifest the controller applies: every object as JSON, separated by document markers. */
export const manifestFor = (objects: object[]) => objects.map((o) => JSON.stringify(o, null, 2)).join("\n---\n");

export type PartState = "waiting" | "starting" | "running" | "failed";

export interface PartStatus {
  name: string;
  state: PartState;
  /** E.g. "1 of 2 ready", or what is wrong. */
  detail: string;
}

/** Pod states that will not fix themselves without a change. */
const BROKEN = ["ImagePullBackOff", "ErrImagePull", "CrashLoopBackOff", "CreateContainerConfigError", "InvalidImageName", "Error", "OOMKilled"];

/** How one workload is doing, with a pod's complaint when something is stuck. */
export function partStatus(name: string, workloads: KubeWorkload[], pods: KubePod[]): PartStatus {
  const w = workloads.find((x) => x.name === name);
  if (!w) return { name, state: "waiting", detail: "Not created yet" };
  const mine = pods.filter((p) => p.name.startsWith(`${name}-`));
  const bad = mine.find((p) => BROKEN.includes(p.status));
  if (bad) return { name, state: "failed", detail: `${bad.name} is ${bad.status}${bad.restarts > 0 ? ` (restarted ${bad.restarts} times)` : ""}` };
  const unplaced = mine.find((p) => p.phase === "Pending" && !p.node_name && p.status === "Pending");
  if (w.ready >= w.desired && w.desired > 0) return { name, state: "running", detail: `${w.ready} of ${w.desired} ready` };
  const detail = `${w.ready} of ${w.desired} ready` + (unplaced ? `. ${unplaced.name} is waiting for a node with room` : "");
  return { name, state: "starting", detail };
}

/** The address of the site once the load balancer has an address and a port, else undefined. */
export function siteAddress(services: KubeService[], fallbackIp?: string, service = "wordpress"): string | undefined {
  const svc = services.find((s) => s.name === service);
  if (!svc) return undefined;
  const port = /^(\d+)/.exec(svc.ports[0] ?? "")?.[1];
  const ip = svc.external_ips[0] ?? fallbackIp;
  return port && ip ? `http://${ip}${port === "80" ? "" : `:${port}`}/` : undefined;
}
