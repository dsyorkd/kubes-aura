import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "@/auth/AuthContext";
import Layout from "@/components/Layout";
import RequireRole from "@/components/RequireRole";
import Login from "@/pages/Login";
import Dashboard from "@/pages/Dashboard";
import Nodes from "@/pages/Nodes";
import NodeDetail from "@/pages/NodeDetail";
import Clusters from "@/pages/Clusters";
import ClusterDetail from "@/pages/ClusterDetail";
import ClusterExplorer from "@/explorer/ClusterExplorer";
import NewCluster from "@/pages/NewCluster";
import NewNode from "@/pages/NewNode";
import AddNode from "@/pages/AddNode";
import FleetDns from "@/pages/FleetDns";
import Certificates from "@/pages/Certificates";
import Projects from "@/projects/Projects";
import KubernetesProject from "@/projects/KubernetesProject";
import LedProject from "@/projects/LedProject";
import PiholeProject from "@/projects/PiholeProject";
import WebDbProject from "@/projects/WebDbProject";
import IstioProject from "@/projects/IstioProject";
import Observability from "@/observability/Observability";
import NetworkMapPage from "@/pages/NetworkMapPage";
import ProjectPage from "@/projects/ProjectPage";
import "./index.css";

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route element={<Layout />}>
              <Route index element={<Dashboard />} />
              <Route path="projects" element={<Projects />} />
              <Route path="projects/kubernetes" element={<KubernetesProject />} />
              <Route path="projects/led" element={<LedProject />} />
              <Route path="projects/pihole" element={<PiholeProject />} />
              <Route path="projects/web-db" element={<WebDbProject />} />
              <Route path="network" element={<NetworkMapPage />} />
              <Route path="observe" element={<Observability />} />
              <Route path="projects/istio" element={<IstioProject />} />
              <Route path="projects/:id/place" element={<ProjectPage />} />
              <Route path="projects/:id" element={<ProjectPage />} />
              <Route path="setup" element={<Navigate to="/projects/kubernetes" replace />} />
              <Route path="nodes" element={<Nodes />} />
              <Route path="certificates" element={<RequireRole min="admin"><Certificates /></RequireRole>} />
              <Route path="discovery" element={<RequireRole min="admin"><FleetDns /></RequireRole>} />
              <Route path="nodes/add" element={<RequireRole min="admin"><AddNode /></RequireRole>} />
              <Route path="nodes/new" element={<RequireRole min="operator"><NewNode /></RequireRole>} />
              <Route path="nodes/:id" element={<NodeDetail />} />
              <Route path="clusters" element={<Clusters />} />
              <Route path="clusters/new" element={<RequireRole min="operator"><NewCluster /></RequireRole>} />
              <Route path="clusters/:id" element={<ClusterDetail />} />
              <Route path="clusters/:id/explore" element={<ClusterExplorer />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
