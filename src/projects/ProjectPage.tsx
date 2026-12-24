import { Link, Navigate, useMatch, useParams } from "react-router-dom";
import { useAuth } from "@/auth/AuthContext";
import { useClusters, useNodes } from "@/api/hooks";
import { Card, ErrorState, LinkButton, Loading } from "@/components/ui";
import Architecture from "./Architecture";
import { PROJECTS, layoutSize } from "./catalog";
import PlacementPicker from "./PlacementPicker";

/** A project's overview: what it is, how it could be laid out, and whether your nodes are enough. */
export default function ProjectPage() {
  const { can } = useAuth();
  const { id } = useParams();
  const place = useMatch("/projects/:id/place") !== null;
  const nodesQ = useNodes();
  const clustersQ = useClusters();
  const project = PROJECTS.find((p) => p.id === id);
  if (!project) return <Navigate to="/projects" replace />;
  if (project.path && !place) return <Navigate to={project.path} replace />;
  if (nodesQ.isLoading) return <Loading />;
  if (nodesQ.error) return <ErrorState error={nodesQ.error} />;
  const nodes = nodesQ.data?.nodes ?? [];
  const clusters = clustersQ.data?.clusters ?? [];

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <Link className="text-sm text-slate-500 hover:underline" to="/projects">← All projects</Link>
        <h1 className="mt-1 text-2xl font-bold">{project.title}</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{project.blurb}</p>
        <p className="mt-2 text-xs text-slate-500"><span className="font-medium">You'll learn:</span> {project.learn}</p>
      </div>
      <p role="note" className="rounded-md bg-slate-100 p-3 text-sm dark:bg-slate-800">
        {project.k8sDeploy
          ? "Pick where it should run, on separate nodes or on a Kubernetes cluster, then build it."
          : "The guided build for this project isn't ready yet. Here is where it could run on your nodes, so you can plan your hardware."}
      </p>
      <Card title="Where could it run?">
        <PlacementPicker project={project} nodes={nodes} clusters={clusters} />
      </Card>
      <div className="grid gap-4 md:grid-cols-2">
        {(project.layouts ?? []).map((l) => {
          const need = layoutSize(l);
          return (
            <Card key={l.id} title={l.title}>
              <div className="space-y-3">
                <Architecture tiers={l.tiers} />
                <p className="text-sm text-slate-600 dark:text-slate-400">{l.blurb}</p>
                <p className="text-xs text-slate-500">Uses {need} {need === 1 ? "node" : "nodes"}, or fewer on a Kubernetes cluster.</p>
              </div>
            </Card>
          );
        })}
      </div>
      {can("admin") && <LinkButton variant="outline" to="/nodes/add">Add a node</LinkButton>}
    </div>
  );
}
