import { Link } from "react-router-dom";
import clsx from "clsx";
import { useNodes } from "@/api/hooks";
import { Card, ErrorState, LinkButton, Loading } from "@/components/ui";
import { PROJECTS, fit, usableNodes, type Level, type Project } from "./projects";

const LEVELS: Record<Level, string> = { starter: "Starter", intermediate: "Intermediate", advanced: "Advanced" };

/** Things to build with the Pis you have. Open any time; each card says whether your nodes can take it on. */
export default function Projects() {
  const nodes = useNodes();
  if (nodes.isLoading) return <Loading />;
  if (nodes.error) return <ErrorState error={nodes.error} />;
  const list = nodes.data?.nodes ?? [];
  const usable = usableNodes(list).length;

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Projects</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Pick something to build. Each project lists the parts it needs and checks them against your registered Pis.
          You have <strong>{usable}</strong> usable {usable === 1 ? "Pi" : "Pis"}. <Link className="underline" to="/nodes/add">Add another</Link>.
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {PROJECTS.map((p) => <ProjectCard key={p.id} project={p} nodes={list} />)}
      </div>
    </div>
  );
}

function ProjectCard({ project, nodes }: { project: Project; nodes: Parameters<typeof fit>[1] }) {
  const f = fit(project, nodes);
  return (
    <Card>
      <div className="flex items-start justify-between gap-2">
        <h2 className="font-semibold">{project.title}</h2>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs dark:bg-slate-800">{LEVELS[project.level]}</span>
      </div>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{project.blurb}</p>
      <ul className="mt-3 space-y-1 text-sm" aria-label="Parts">
        {f.assignments.map((a, i) => (
          <li key={i} className="flex justify-between gap-2">
            <span>{a.component.role}</span>
            <span className={clsx(a.node ? "text-green-700 dark:text-green-400" : "text-slate-500")}>
              {a.node ? a.node.name : "needs a Pi"}
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-4 text-sm">
        {!project.path ? (
          <span className="text-slate-500">Coming soon. {f.ok ? "Your Pis are ready for it." : f.missing}</span>
        ) : (
          <LinkButton to={project.path}>{f.ok ? "Start" : "Start (add a Pi on the way)"}</LinkButton>
        )}
      </div>
    </Card>
  );
}
