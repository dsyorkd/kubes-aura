import { StrictMode, lazy } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createBrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { UnsavedGuard } from "@/guard/UnsavedChanges";
import { AuthProvider } from "@/auth/AuthContext";
import Layout from "@/components/Layout";
import RequireRole from "@/components/RequireRole";
import Login from "@/pages/Login";
import Dashboard from "@/pages/Dashboard";
import Nodes from "@/pages/Nodes";
import NodeDetail from "@/pages/NodeDetail";
import Clusters from "@/pages/Clusters";
import ClusterDetail from "@/pages/ClusterDetail";
import NewCluster from "@/pages/NewCluster";
import NewNode from "@/pages/NewNode";
import AddNode from "@/pages/AddNode";
import FleetDns from "@/pages/FleetDns";
import Certificates from "@/pages/Certificates";
import Updates from "@/pages/Updates";
import "./index.css";

// The big areas load when they are opened, so the first page is small.
const lazyPages = {
  ClusterExplorer: lazy(() => import("@/explorer/ClusterExplorer")),
  KubernetesProject: lazy(() => import("@/projects/KubernetesProject")),
  LedProject: lazy(() => import("@/projects/LedProject")),
  PiholeProject: lazy(() => import("@/projects/PiholeProject")),
  IstioProject: lazy(() => import("@/projects/IstioProject")),
  FailoverProject: lazy(() => import("@/projects/FailoverProject")),
  FileServerProject: lazy(() => import("@/projects/FileServerProject")),
  GitProject: lazy(() => import("@/projects/GitProject")),
  Observability: lazy(() => import("@/observability/Observability")),
  NetworkMapPage: lazy(() => import("@/pages/NetworkMapPage")),
  ProjectPage: lazy(() => import("@/projects/ProjectPage")),
  Projects: lazy(() => import("@/projects/Projects")),
};
const { ClusterExplorer, KubernetesProject, LedProject, PiholeProject, IstioProject, FailoverProject, FileServerProject, GitProject, Observability, NetworkMapPage, ProjectPage, Projects } = lazyPages;

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

// A data router (not <BrowserRouter>) so navigation can be held back while a form has unsaved edits. One splat route
// holds the whole app, so the routes below are unchanged.
function App() {
  return (
        <AuthProvider>
          <UnsavedGuard />
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route element={<Layout />}>
              <Route index element={<Dashboard />} />
              <Route path="projects" element={<Projects />} />
              <Route path="projects/kubernetes" element={<KubernetesProject />} />
              <Route path="projects/led" element={<LedProject />} />
              <Route path="projects/pihole" element={<PiholeProject />} />
              <Route path="network" element={<NetworkMapPage />} />
              <Route path="observe" element={<Observability />} />
              <Route path="projects/istio" element={<IstioProject />} />
              <Route path="projects/failover-lab" element={<FailoverProject />} />
              <Route path="projects/file-server" element={<FileServerProject />} />
              <Route path="projects/git" element={<GitProject />} />
              <Route path="projects/:id/place" element={<ProjectPage />} />
              <Route path="projects/:id" element={<ProjectPage />} />
              <Route path="setup" element={<Navigate to="/projects/kubernetes" replace />} />
              <Route path="nodes" element={<Nodes />} />
              <Route path="updates" element={<RequireRole min="operator"><Updates /></RequireRole>} />
              <Route path="certificates" element={<RequireRole min="admin"><Certificates /></RequireRole>} />
              <Route path="discovery" element={<RequireRole min="admin"><FleetDns /></RequireRole>} />
              <Route path="nodes/add" element={<RequireRole min="admin"><AddNode /></RequireRole>} />
              <Route path="nodes/new" element={<RequireRole min="operator"><NewNode /></RequireRole>} />
              <Route path="nodes/:id" element={<NodeDetail />} />
              <Route path="nodes/:id/:tab" element={<NodeDetail />} />
              <Route path="clusters" element={<Clusters />} />
              <Route path="clusters/new" element={<RequireRole min="operator"><NewCluster /></RequireRole>} />
              <Route path="clusters/:id" element={<ClusterDetail />} />
              <Route path="clusters/:id/explore" element={<ClusterExplorer />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AuthProvider>
  );
}

const router = createBrowserRouter([{ path: "*", element: <App /> }]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
