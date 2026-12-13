import { Cpu, LayoutDashboard, LogOut, Network } from "lucide-react";
import { NavLink, Outlet, Navigate, useLocation } from "react-router-dom";
import clsx from "clsx";
import { useAuth } from "@/auth/AuthContext";
import { Loading } from "./ui";

const NAV = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/nodes", label: "Nodes", icon: Cpu },
  { to: "/clusters", label: "Clusters", icon: Network },
];

export default function Layout() {
  const { user, loading, logout } = useAuth();
  const loc = useLocation();
  if (loading) return <Loading />;
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search + loc.hash }} />;

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="border-b border-slate-200 bg-white md:w-56 md:border-b-0 md:border-r dark:border-slate-800 dark:bg-slate-900">
        <div className="px-4 py-4 text-lg font-bold">Kubes Aura</div>
        <nav className="flex gap-1 px-2 pb-2 md:flex-col" aria-label="Main">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end}
              className={({ isActive }) => clsx("flex items-center gap-2 rounded-md px-3 py-2 text-sm",
                isActive ? "bg-indigo-50 font-medium text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300"
                         : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800")}>
              <Icon size={16} />{label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto hidden border-t border-slate-200 p-4 text-sm md:block dark:border-slate-800">
          <div className="font-medium">{user.username}</div>
          <div className="text-xs text-slate-500">{user.role}</div>
          <button onClick={logout} className="mt-2 flex items-center gap-1.5 text-slate-600 hover:underline dark:text-slate-400">
            <LogOut size={14} />Sign out
          </button>
        </div>
      </aside>
      <main className="flex-1 p-4 md:p-8"><Outlet /></main>
    </div>
  );
}
