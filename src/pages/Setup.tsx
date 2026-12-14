import { useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import clsx from "clsx";
import { Check } from "lucide-react";
import {
  useBootstrapCluster, useClusters, useCreateCluster, useCreateGPIO, useNodeGPIO, useNodes, useWriteGPIO, valid,
} from "@/api/hooks";
import type { Cluster, PiNode } from "@/api/types";
import { useAuth } from "@/auth/AuthContext";
import { Button, Card, ErrorState, Field, LinkButton, Loading, StatusBadge, inputClass } from "@/components/ui";
import { clusterProgress, needsServer, setupSteps, type StepId } from "./setupSteps";

/** First-run guide: a Pi, a cluster, Kubernetes, then something you can see happen. */
export default function Setup() {
  const nodes = useNodes();
  const clusters = useClusters();
  const [ledDone, setLedDone] = useState(false);

  if (nodes.isLoading || clusters.isLoading) return <Loading />;
  if (nodes.error || clusters.error) return <ErrorState error={nodes.error ?? clusters.error} />;

  const nodeList = nodes.data?.nodes ?? [];
  const clusterList = clusters.data?.clusters ?? [];
  const steps = setupSteps(nodeList, clusterList, ledDone);
  const current = steps.find((s) => s.state === "current")?.id;
  const allDone = steps.every((s) => s.state === "done");

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <Link className="text-sm text-slate-500 hover:underline" to="/projects">← All projects</Link>
        <h1 className="mt-1 text-2xl font-bold">Let's get your Pis running</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Four small steps. Each one checks the real state of your controller, so you can leave and come back, or do a step another way, and this page keeps up.
        </p>
      </div>

      <ol className="flex flex-wrap gap-2" aria-label="Setup progress">
        {steps.map((s, i) => (
          <li key={s.id} aria-current={s.state === "current" ? "step" : undefined}
            className={clsx("flex items-center gap-2 rounded-full border px-3 py-1 text-sm",
              s.state === "done" && "border-green-300 bg-green-50 text-green-800 dark:border-green-900 dark:bg-green-950 dark:text-green-300",
              s.state === "current" && "border-indigo-400 bg-indigo-50 font-medium text-indigo-800 dark:border-indigo-700 dark:bg-indigo-950 dark:text-indigo-200",
              s.state === "todo" && "border-slate-200 text-slate-500 dark:border-slate-800")}>
            {s.state === "done" ? <Check size={14} aria-label="done" /> : <span className="text-xs">{i + 1}</span>}
            {s.title}
          </li>
        ))}
      </ol>

      {allDone && (
        <Card>
          <p className="font-medium">You're set. 🎉</p>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            You have a Pi, a running cluster, and hardware you can control from a browser. Add more Pis from <Link className="underline" to="/nodes/add">Nodes</Link> and they can join the same cluster.
          </p>
          <div className="mt-3"><LinkButton to="/projects">Pick your next project</LinkButton></div>
        </Card>
      )}

      <Step id="pi" current={current} title="1. Add your first Pi">
        <AddPi nodes={nodeList} />
      </Step>
      <Step id="cluster" current={current} title="2. Name your cluster">
        <NameCluster clusters={clusterList} />
      </Step>
      <Step id="kubernetes" current={current} title="3. Start Kubernetes">
        <StartKubernetes nodes={nodeList} clusters={clusterList} />
      </Step>
      <Step id="led" current={current} title="4. Blink an LED">
        <BlinkLed nodes={nodeList} onDone={() => setLedDone(true)} done={ledDone} />
      </Step>
    </div>
  );
}

/** Only the step you are on is open; finished and upcoming ones stay out of the way. */
function Step({ id, current, title, children }: { id: StepId; current?: StepId; title: string; children: ReactNode }) {
  if (id !== current) return null;
  return <Card title={title}>{children}</Card>;
}

function NeedRole({ role, children }: { role: "operator" | "admin"; children: ReactNode }) {
  const { can } = useAuth();
  if (can(role)) return <>{children}</>;
  return <p className="text-sm text-slate-500">This step needs the {role} role. Ask an admin, or sign in as one.</p>;
}

function AddPi({ nodes }: { nodes: PiNode[] }) {
  return (
    <NeedRole role="admin">
      <div className="space-y-3 text-sm">
        <p>
          Your Pi needs the <code>pi</code> program and a one-time key to introduce itself to this controller. We'll make both for you: a single command to paste into the Pi, or files to drop on its SD card.
        </p>
        <LinkButton to="/nodes/add">Get the install command</LinkButton>
        <p className="text-slate-500" role="status">
          {nodes.length === 0 ? "Waiting for your Pi to appear here… this page updates by itself when it joins." : "Your Pi has joined."}
        </p>
      </div>
    </NeedRole>
  );
}

function NameCluster({ clusters }: { clusters: Cluster[] }) {
  const create = useCreateCluster();
  const [name, setName] = useState("homelab");
  function submit(e: FormEvent) {
    e.preventDefault();
    create.mutate({ name: name.trim(), description: "Created from the setup guide" });
  }
  if (clusters.length > 0) return <p className="text-sm">Cluster <strong>{clusters[0].name}</strong> exists.</p>;
  return (
    <NeedRole role="operator">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm">A cluster is the group of Pis that work together. You can have several later; pick any name for now.</p>
        {create.error && <ErrorState error={create.error} />}
        <Field label="Cluster name" hint="Letters, digits, dots, hyphens or underscores.">
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} required maxLength={63} />
        </Field>
        <Button type="submit" disabled={create.isPending || !name.trim()}>{create.isPending ? "Creating…" : "Create cluster"}</Button>
      </form>
    </NeedRole>
  );
}

function StartKubernetes({ nodes, clusters }: { nodes: PiNode[]; clusters: Cluster[] }) {
  const bootstrap = useBootstrapCluster();
  const cluster = clusters.find(needsServer) ?? clusters.find((c) => c.status === "provisioning") ?? clusters[0];
  const free = nodes.filter((n) => n.cluster_id === undefined || n.cluster_id === cluster?.id);
  const [nodeId, setNodeId] = useState<number | "">("");
  const chosen = nodeId === "" ? free[0]?.id : nodeId;

  if (!cluster) return null;
  const installing = cluster.status === "provisioning";

  return (
    <NeedRole role="operator">
      <div className="space-y-4 text-sm">
        <p>
          This installs K3s, a small Kubernetes, on one of your Pis and makes it the brain of <strong>{cluster.name}</strong>. Other Pis can join it later.
        </p>
        <div className="flex items-center gap-2">
          <StatusBadge status={cluster.status} />
          <span role="status">{clusterProgress(cluster)}</span>
        </div>
        {cluster.status === "failed" && cluster.status_message && (
          <p role="alert" className="rounded-md bg-red-50 p-3 text-red-800 dark:bg-red-950 dark:text-red-200">
            {cluster.status_message}
          </p>
        )}
        {bootstrap.error && <ErrorState error={bootstrap.error} />}
        {!installing && (
          <>
            <Field label="Which Pi should run it?" hint="Pick the sturdiest one you have; a Pi 4 or 5 with 4 GB or more is comfortable.">
              <select className={inputClass} value={chosen ?? ""} onChange={(e) => setNodeId(Number(e.target.value))}>
                {free.map((n) => <option key={n.id} value={n.id}>{n.name} ({n.ip_address})</option>)}
              </select>
            </Field>
            <Button
              disabled={!valid(chosen ?? 0) || bootstrap.isPending}
              onClick={() => chosen && bootstrap.mutate({ clusterId: cluster.id, nodeId: chosen })}>
              {bootstrap.isPending ? "Starting…" : cluster.status === "failed" ? "Try again" : "Install Kubernetes"}
            </Button>
          </>
        )}
      </div>
    </NeedRole>
  );
}

const DEFAULT_PIN = 17; // BCM 17, a common first-LED pin

function BlinkLed({ nodes, onDone, done }: { nodes: PiNode[]; onDone: () => void; done: boolean }) {
  const [nodeId, setNodeId] = useState<number | "">("");
  const [pin, setPin] = useState(DEFAULT_PIN);
  const id = nodeId === "" ? nodes[0]?.id ?? 0 : nodeId;
  const gpio = useNodeGPIO(id);
  const create = useCreateGPIO(id);
  const write = useWriteGPIO(id);
  const led = gpio.data?.devices.find((d) => d.direction === "output");

  function set(value: number) {
    if (!led) return;
    write.mutate({ id: led.id, value }, { onSuccess: onDone });
  }

  return (
    <NeedRole role="operator">
      <div className="space-y-4 text-sm">
        <p>
          Wire an LED and a resistor (around 330 Ω) between a GPIO pin and ground, then switch it from here. No LED? A multimeter on the pin works too.
        </p>
        <Field label="Which Pi?">
          <select className={inputClass} value={id} onChange={(e) => setNodeId(Number(e.target.value))}>
            {nodes.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
          </select>
        </Field>
        {!led ? (
          <>
            {create.error && <ErrorState error={create.error} />}
            <Field label="GPIO pin (BCM number)" hint="Pin 17 is physical pin 11.">
              <input className={inputClass} type="number" min={0} max={40} value={pin} onChange={(e) => setPin(Number(e.target.value))} />
            </Field>
            <Button disabled={!valid(id) || create.isPending}
              onClick={() => create.mutate({ name: `led-${pin}`, node_id: id, pin_number: pin, direction: "output", pull_mode: "none", device_type: "digital" })}>
              {create.isPending ? "Setting up…" : "Set up the pin"}
            </Button>
          </>
        ) : (
          <>
            {write.error && <ErrorState error={write.error} />}
            <div className="flex items-center gap-2">
              <Button disabled={write.isPending} onClick={() => set(1)}>Turn on</Button>
              <Button variant="outline" disabled={write.isPending} onClick={() => set(0)}>Turn off</Button>
              <span className="text-slate-500">Pin {led.pin_number} is {led.value ? "on" : "off"}.</span>
            </div>
            {done && <p className="text-green-700 dark:text-green-400">That worked. Your browser just moved a pin on a Pi.</p>}
          </>
        )}
      </div>
    </NeedRole>
  );
}
