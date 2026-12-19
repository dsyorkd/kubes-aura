import { Link, Navigate, useParams } from "react-router-dom";
import { useNodes } from "@/api/hooks";
import { Card, ErrorState, LinkButton, Loading } from "@/components/ui";
import Architecture from "./Architecture";
import { PROJECTS, layoutSize, usableNodes } from "./catalog";

/** A project's overview: what it is, how it could be laid out, and whether your nodes are enough. */
export default function ProjectPage() {
  const { id } = useParams();
  const nodesQ = useNodes();
  const project = PROJECTS.find((p) => p.id === id);
  if (!project) return <Navigate to="/projects" replace />;
  if (project.path) return <Navigate to={project.path} replace />;
  if (nodesQ.isLoading) return <Loading />;
  if (nodesQ.error) return <ErrorState error={nodesQ.error} />;
  const have = usableNodes(nodesQ.data?.nodes ?? []).length;

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <Link className="text-sm text-slate-500 hover:underline" to="/projects">← All projects</Link>
        <h1 className="mt-1 text-2xl font-bold">{project.title}</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{project.blurb}</p>
        <p className="mt-2 text-xs text-slate-500"><span className="font-medium">You'll learn:</span> {project.learn}</p>
      </div>
      <p role="note" className="rounded-md bg-slate-100 p-3 text-sm dark:bg-slate-800">
        The guided build for this project isn't ready yet. Deploying services onto your nodes is the next piece we're building. Here is how it will be laid out, so you can plan your hardware.
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        {(project.layouts ?? []).map((l) => {
          const need = layoutSize(l);
          const ok = have >= need;
          return (
            <Card key={l.id} title={l.title}>
              <div className="space-y-3">
                <Architecture tiers={l.tiers} />
                <p className="text-sm text-slate-600 dark:text-slate-400">{l.blurb}</p>
                <p className={ok ? "text-xs text-green-700 dark:text-green-400" : "text-xs text-amber-700 dark:text-amber-400"}>
                  {ok ? `Needs ${need} ${need === 1 ? "node" : "nodes"}: you have enough` : `Needs ${need} ${need === 1 ? "node" : "nodes"}: add ${need - have} more`}
                </p>
              </div>
            </Card>
          );
        })}
      </div>
      <LinkButton variant="outline" to="/nodes/add">Add a node</LinkButton>
    </div>
  );
}
