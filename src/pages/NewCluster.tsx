import { useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useCreateCluster, useNodes } from "@/api/hooks";
import type { ClusterNetwork } from "@/api/types";
import { Button, Card, ErrorState, Field, inputClass } from "@/components/ui";
import AddressMap from "@/network/AddressMap";
import { cleanNetwork, networkProblems, NETWORK_PRESETS } from "@/network/clusterNetwork";
import { freeNodes } from "@/projects/plan";

type Role = "master" | "worker";

export default function NewCluster() {
  const nav = useNavigate();
  const create = useCreateCluster();
  const nodes = useNodes();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [roles, setRoles] = useState<Record<number, Role>>({});
  const [network, setNetwork] = useState<ClusterNetwork>({});
  const [presetId, setPresetId] = useState("default");
  const [sans, setSans] = useState("");

  const free = useMemo(() => freeNodes(nodes.data?.nodes ?? []), [nodes.data]);
  const chosen = free.filter((n) => roles[n.id]);
  const servers = chosen.filter((n) => roles[n.id] === "master");
  const full = useMemo<ClusterNetwork>(
    () => ({ ...network, tls_sans: sans.split(/[\s,]+/).filter(Boolean) }),
    [network, sans],
  );
  const problems = networkProblems(full, chosen);
  const serverNote =
    chosen.length === 0 ? null
      : servers.length === 0 ? "Pick one node as the control plane, or leave the nodes out for now."
      : servers.length === 2 ? "Two control plane servers is worse than one: they cannot agree when one fails. Use one, or three."
      : servers.length > 1 ? `${servers.length} control plane servers make a highly available cluster that survives losing ${Math.floor((servers.length - 1) / 2)}.`
      : "One control plane server is the simplest. Add two more later for high availability.";
  const blocked = Object.keys(problems).length > 0 || (chosen.length > 0 && servers.length === 0) || servers.length === 2;

  function pick(id: number, role: Role | "") {
    setRoles((r) => {
      const next = { ...r };
      if (role) next[id] = role;
      else delete next[id];
      return next;
    });
  }

  function choosePreset(id: string) {
    setPresetId(id);
    setNetwork(NETWORK_PRESETS.find((p) => p.id === id)?.network ?? {});
  }

  function edit(patch: Partial<ClusterNetwork>) {
    setPresetId("custom");
    setNetwork((n) => ({ ...n, ...patch }));
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    create.mutate(
      {
        name,
        description,
        ...(chosen.length ? { nodes: chosen.map((n) => ({ node_id: n.id, role: roles[n.id] })) } : {}),
        network: cleanNetwork(full),
        ...(submitter?.dataset.start === "1" ? { start: true } : {}),
      },
      { onSuccess: (c) => nav(`/clusters/${c.id}`) },
    );
  }

  const busy = create.isPending;
  return (
    <form onSubmit={submit} className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-bold">New cluster</h1>
      {create.error && <ErrorState error={create.error} />}

      <Card title="Basics">
        <div className="space-y-4">
          <Field label="Name" hint="Letters, digits, dots, hyphens or underscores; up to 63 characters.">
            <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} required maxLength={63} />
          </Field>
          <Field label="Description (optional)">
            <input className={inputClass} value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
        </div>
      </Card>

      <Card title="Nodes (optional)">
        <p className="mb-3 text-sm text-slate-400">
          Choose which nodes build this cluster, or skip this and add them later. Nothing is installed until you start the cluster.
        </p>
        {nodes.isLoading ? <p className="text-sm text-slate-500">Loading nodes…</p>
          : free.length === 0 ? <p className="text-sm text-slate-500">No free nodes. Every registered node is already in a cluster, or none are registered yet.</p>
          : (
            <ul className="divide-y divide-slate-800">
              {free.map((n) => (
                <li key={n.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span>
                    <span className="font-medium">{n.name}</span>{" "}
                    <span className="font-mono text-xs text-slate-500">{n.ip_address}</span>
                    <span className="block text-xs text-slate-500">{[n.model, n.architecture].filter(Boolean).join(" · ")}</span>
                  </span>
                  <select aria-label={`Role of ${n.name}`} className={inputClass + " !mt-0 !w-auto min-w-44"} value={roles[n.id] ?? ""}
                    onChange={(e) => pick(n.id, e.target.value as Role | "")}>
                    <option value="">Not in this cluster</option>
                    <option value="master">Control plane</option>
                    <option value="worker">Worker</option>
                  </select>
                </li>
              ))}
            </ul>
          )}
        {serverNote && <p className="mt-3 text-sm text-slate-300">{serverNote}</p>}
      </Card>

      <Card title="Networking (optional)">
        <p className="mb-3 text-sm text-slate-400">
          Kubernetes gives pods and services their own address ranges, separate from your home network. The defaults suit most setups; change them if a range clashes with your LAN or VPN, or to try a different pod network.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {NETWORK_PRESETS.map((p) => (
            <button type="button" key={p.id} onClick={() => choosePreset(p.id)} aria-pressed={presetId === p.id}
              className={`rounded-lg border p-3 text-left text-sm ${presetId === p.id ? "border-sky-400 bg-sky-400/10" : "border-slate-700 hover:border-slate-500"}`}>
              <span className="font-medium">{p.title}</span>
              <span className="mt-1 block text-xs text-slate-400">{p.blurb}</span>
            </button>
          ))}
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Pod range" hint={problems.pod_cidr ?? "Default 10.42.0.0/16"}>
            <input className={inputClass} value={network.pod_cidr ?? ""} placeholder="10.42.0.0/16" onChange={(e) => edit({ pod_cidr: e.target.value })} />
          </Field>
          <Field label="Service range" hint={problems.service_cidr ?? "Default 10.43.0.0/16"}>
            <input className={inputClass} value={network.service_cidr ?? ""} placeholder="10.43.0.0/16" onChange={(e) => edit({ service_cidr: e.target.value })} />
          </Field>
          <Field label="Cluster DNS address" hint={problems.cluster_dns ?? "Inside the service range. Default 10.43.0.10"}>
            <input className={inputClass} value={network.cluster_dns ?? ""} placeholder="10.43.0.10" onChange={(e) => edit({ cluster_dns: e.target.value })} />
          </Field>
          <Field label="Pod network (CNI)" hint={problems.flannel_backend ?? "Flannel is built in. Choose none to install your own."}>
            <select className={inputClass} value={network.cni === "none" ? "none" : network.flannel_backend ?? "flannel"}
              onChange={(e) => {
                const v = e.target.value;
                edit(v === "none" ? { cni: "none", flannel_backend: undefined }
                  : { cni: "flannel", flannel_backend: v === "flannel" ? undefined : (v as ClusterNetwork["flannel_backend"]) });
              }}>
              <option value="flannel">Flannel (VXLAN, default)</option>
              <option value="host-gw">Flannel host-gw (fastest, nodes on one subnet)</option>
              <option value="wireguard-native">Flannel WireGuard (encrypted)</option>
              <option value="none">None: I will install my own</option>
            </select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Extra API server names or addresses" hint={problems.tls_sans ?? "For a load balancer or DNS name in front of the control plane. Separate with commas."}>
              <input className={inputClass} value={sans} placeholder="k8s.home.lan, 192.168.1.50" onChange={(e) => setSans(e.target.value)} />
            </Field>
          </div>
        </div>
        {problems.nodes && <p role="alert" className="mt-3 text-sm text-red-400">{problems.nodes}</p>}
        <div className="mt-5 border-t border-slate-800 pt-4">
          <AddressMap network={full} nodes={chosen} />
        </div>
      </Card>

      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={busy || blocked}>{busy ? "Creating…" : "Create cluster"}</Button>
        {servers.length > 0 && (
          <Button type="submit" data-start="1" disabled={busy || blocked}>
            Create and start
          </Button>
        )}
      </div>
    </form>
  );
}
