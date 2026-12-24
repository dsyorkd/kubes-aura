import { Link } from "react-router-dom";
import { useAuth } from "@/auth/AuthContext";
import clsx from "clsx";
import {
  Activity, ArrowRight, Boxes, Clock, Database, FolderOpen, GitBranch, Lightbulb, Network, ShieldCheck, Waypoints, Shuffle, type LucideIcon,
} from "lucide-react";
import { useClusters, useNodes } from "@/api/hooks";
import { ErrorState, Loading } from "@/components/ui";
import type { Cluster, PiNode } from "@/api/types";
import { PROJECTS, usableNodes, type IconName, type Level, type Project } from "./catalog";
import { whereItFits } from "./placement";

const ICONS: Record<IconName, LucideIcon> = {
  kubernetes: Boxes, shield: ShieldCheck, led: Lightbulb, database: Database, balancer: Network,
  failover: Shuffle, monitoring: Activity, git: GitBranch, files: FolderOpen, mesh: Waypoints,
};
const TINTS: Record<Level, string> = {
  starter: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
  intermediate: "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
  advanced: "bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300",
};
const LEVEL_DOTS: Record<Level, number> = { starter: 1, intermediate: 2, advanced: 3 };
const LEVEL_NAMES: Record<Level, string> = { starter: "Starter", intermediate: "Intermediate", advanced: "Advanced" };
const SECTIONS: { level: Level; title: string; blurb: string }[] = [
  { level: "starter", title: "Start here", blurb: "One or two nodes and an afternoon." },
  { level: "intermediate", title: "Build something real", blurb: "Several services working together." },
  { level: "advanced", title: "Systems labs", blurb: "Break things on purpose and learn how systems survive." },
];

/** Things to build with the nodes you have, grouped by difficulty. */
export default function Projects() {
  const { can } = useAuth();
  const nodes = useNodes();
  const clustersQ = useClusters();
  if (nodes.isLoading) return <Loading />;
  if (nodes.error) return <ErrorState error={nodes.error} />;
  const list = nodes.data?.nodes ?? [];
  const clusters = clustersQ.data?.clusters ?? [];
  const usable = usableNodes(list).length;

  return (
    <div className="max-w-4xl space-y-10">
      <header>
        <h1 className="text-3xl font-bold">What do you want to build?</h1>
        <p className="mt-2 text-slate-600 dark:text-slate-400">
          Each project walks you through it and checks the plan against the nodes you have registered.
          You have <strong>{usable}</strong> usable {usable === 1 ? "node" : "nodes"}.{" "}
          {can("admin") && <><Link className="underline" to="/nodes/add">Add another</Link>.</>}
        </p>
      </header>
      {SECTIONS.map((s) => {
        const projects = PROJECTS.filter((p) => p.level === s.level);
        if (projects.length === 0) return null;
        return (
          <section key={s.level} aria-labelledby={`sec-${s.level}`}>
            <h2 id={`sec-${s.level}`} className="text-lg font-semibold">{s.title}</h2>
            <p className="mb-3 text-sm text-slate-500">{s.blurb}</p>
            <div className="grid gap-4 md:grid-cols-2">
              {projects.map((p) => <ProjectCard key={p.id} project={p} nodes={list} clusters={clusters} />)}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function Difficulty({ level }: { level: Level }) {
  return (
    <span className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400" title={LEVEL_NAMES[level]}>
      <span className="flex gap-0.5" aria-hidden>
        {[1, 2, 3].map((i) => <span key={i} className={clsx("h-2 w-2 rounded-full", i <= LEVEL_DOTS[level] ? "bg-indigo-500" : "bg-slate-200 dark:bg-slate-700")} />)}
      </span>
      {LEVEL_NAMES[level]}
    </span>
  );
}

function ProjectCard({ project, nodes, clusters }: { project: Project; nodes: PiNode[]; clusters: Cluster[] }) {
  const Icon = ICONS[project.icon];
  const f = whereItFits(project, nodes, clusters);
  const live = !!project.path;
  const target = project.path ?? `/projects/${project.id}`;
  const body = (
    <>
      <div className="flex items-start gap-4">
        <span className={clsx("flex h-12 w-12 shrink-0 items-center justify-center rounded-xl", TINTS[project.level])}><Icon size={24} aria-hidden /></span>
        <div className="min-w-0">
          <h3 className="font-semibold leading-snug">{project.title}</h3>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <Difficulty level={project.level} />
            <span className="flex items-center gap-1 text-xs text-slate-500"><Clock size={12} aria-hidden />~{project.minutes} min</span>
          </div>
        </div>
      </div>
      <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">{project.blurb}</p>
      <p className="mt-2 text-xs text-slate-500"><span className="font-medium">You'll learn:</span> {project.learn}</p>
      <div className="mt-3 flex items-center justify-between gap-2 text-xs">
        <span className={clsx(f.ok ? "text-green-700 dark:text-green-400" : "text-amber-700 dark:text-amber-400")}>
          {f.text}
        </span>
        {live ? <span className="flex items-center gap-1 font-medium text-indigo-600 dark:text-indigo-400">Start <ArrowRight size={14} aria-hidden /></span>
              : <span className="flex items-center gap-1 font-medium text-slate-600 dark:text-slate-400">See layouts <ArrowRight size={14} aria-hidden /></span>}
      </div>
    </>
  );
  const cls = "block rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900";
  return (
    <Link to={target} className={clsx(cls, "hover:border-indigo-400 hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500", !live && "opacity-90")}>
      {body}
      {!live && <span className="sr-only">Guided build coming soon</span>}
    </Link>
  );
}
