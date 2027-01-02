import { DialogHost } from "@/components/dialogs";
import { useEffect, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { live, startLiveUpdates } from "@/api/live";
import { Cpu, LayoutDashboard, Eye, LogOut, Network, RefreshCw, Rocket, ShieldCheck, Waypoints } from "lucide-react";
import { Suspense } from "react";
import { NavLink, Outlet, Navigate, useLocation } from "react-router-dom";
import clsx from "clsx";
import { useAuth } from "@/auth/AuthContext";
import ErrorBoundary from "./ErrorBoundary";
import SignOutEverywhere from "./SignOutEverywhere";
import { Loading } from "./ui";

interface NavItem { to: string; label: string; icon: typeof Cpu; end?: boolean; adminOnly?: boolean; desktopOnly?: boolean }

const NAV: NavItem[] = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/projects", label: "Projects", icon: Rocket },
  { to: "/nodes", label: "Nodes", icon: Cpu },
  { to: "/clusters", label: "Clusters", icon: Network },
  { to: "/network", label: "Network", icon: Waypoints },
  { to: "/observe", label: "Observe", icon: Eye },
  { to: "/updates", label: "Updates", icon: RefreshCw, adminOnly: true },
  // Admins only, and not in the phone's tab bar, which is full; a phone opens /trust instead.
  { to: "/certificates", label: "Certificates", icon: ShieldCheck, adminOnly: true, desktopOnly: true },
];

/** The items this person sees, in the sidebar (wide) or the bottom tab bar (phone). */
export function navFor(role: string | undefined, wide: boolean): NavItem[] {
  return NAV.filter((n) => (!n.adminOnly || role === "admin") && (wide || !n.desktopOnly));
}

function Brand() {
  return <div className="flex items-center gap-2 text-lg font-bold"><span className="inline-block h-6 w-6 rounded-lg bg-gradient-to-br from-cyan-400 via-indigo-500 to-fuchsia-500 shadow-glow-sm" aria-hidden /><span className="aurora-text tracking-tight">Pi Controller</span></div>;
}

export default function Layout() {
  const { user, loading, retrying, logout } = useAuth();
  const loc = useLocation();
  const qc = useQueryClient();
  const isLive = useSyncExternalStore(live.subscribe, () => live.connected);
  const signedIn = !!user;

  // One socket for the whole signed-in session.
  useEffect(() => (signedIn ? startLiveUpdates(qc) : undefined), [signedIn, qc]);

  if (loading && retrying) {
    return <div className="flex min-h-screen items-center justify-center p-6 text-center text-sm text-slate-400" role="status">
      The controller can't be reached right now. Your session is kept; trying again shortly.
    </div>;
  }
  if (loading) return <Loading />;
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search + loc.hash }} />;

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-700/60 bg-slate-950/80 px-4 py-3 backdrop-blur md:hidden">
        <Brand />
        <div className="flex items-center gap-3 text-xs text-slate-500">
          <span className="flex items-center gap-1.5" title={isLive ? "Receiving live updates" : "Polling for updates"}>
            <span className={clsx("inline-block h-2 w-2 rounded-full", isLive ? "animate-pulse-ring bg-emerald-400" : "bg-slate-500")} />{isLive ? "Live" : "Polling"}
          </span>
          <details className="group">
            <summary className="cursor-pointer list-none rounded-md px-1 py-2 font-medium text-slate-300 hover:bg-slate-800 [&::-webkit-details-marker]:hidden">{user.username}</summary>
            <div className="absolute right-3 top-full z-30 mt-1 w-64 rounded-lg border border-slate-700 bg-slate-900 p-3 shadow-xl">
              <SignOutEverywhere />
            </div>
          </details>
          <button onClick={logout} aria-label="Sign out" className="-mr-2 flex h-10 w-10 items-center justify-center rounded-md hover:bg-slate-800"><LogOut size={18} /></button>
        </div>
      </header>
      <aside className="hidden flex-col border-slate-700/60 bg-slate-950/70 backdrop-blur md:flex md:w-56 md:border-r">
        <div className="px-4 py-4"><Brand /></div>
        <nav className="flex flex-col gap-1 px-2 pb-2" aria-label="Main">
          {navFor(user.role, true).map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end}
              className={({ isActive }) => clsx("flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition",
                isActive ? "bg-gradient-to-r from-indigo-500/25 to-transparent font-medium text-white shadow-[inset_2px_0_0_#22d3ee]"
                         : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-100")}>
              <Icon size={16} />{label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto border-t border-slate-700/60 p-4 text-sm">
          <div className="font-medium">{user.username}</div>
          <div className="text-xs text-slate-500">{user.role}</div>
          <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500" title={isLive ? "Receiving live updates" : "Polling for updates"}>
            <span className={clsx("inline-block h-2 w-2 rounded-full", isLive ? "animate-pulse-ring bg-emerald-400" : "bg-slate-500")} />{isLive ? "Live" : "Polling"}
          </div>
          <button onClick={logout} className="mt-2 flex items-center gap-1.5 text-slate-400 hover:text-cyan-300">
            <LogOut size={14} />Sign out
          </button>
          <SignOutEverywhere />
        </div>
      </aside>
      <DialogHost />
      <main className="min-w-0 flex-1 p-4 pb-24 md:p-8 md:pb-8"><ErrorBoundary resetKey={loc.pathname}><Suspense fallback={<Loading />}><Outlet /></Suspense></ErrorBoundary></main>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 flex overflow-x-auto border-t border-slate-700/60 bg-slate-950/90 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {navFor(user.role, false).map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end}
            className={({ isActive }) => clsx("flex min-h-14 min-w-[4.5rem] flex-1 shrink-0 flex-col items-center justify-center gap-0.5 text-[11px]",
              isActive ? "font-medium text-cyan-300" : "text-slate-500")}>
            <Icon size={20} />{label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
