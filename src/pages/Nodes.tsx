import { useNodes } from "@/api/hooks";
import { useAuth } from "@/auth/AuthContext";
import NodeTable from "@/components/NodeTable";
import PendingJoinRequests from "@/components/PendingJoinRequests";
import { Card, LinkButton, ErrorState, Loading } from "@/components/ui";

export default function Nodes() {
  const { data, isLoading, error } = useNodes();
  const { can } = useAuth();
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Nodes</h1>
        <div className="flex flex-wrap justify-end gap-2">
          {can("admin") && <LinkButton to="/discovery" variant="outline">Other networks</LinkButton>}
          {can("admin") && <LinkButton to="/certificates" variant="outline">Certificates</LinkButton>}
          {can("operator") && <LinkButton to="/nodes/new" variant="outline">Register manually</LinkButton>}
          {can("admin") && <LinkButton to="/nodes/add">Add node</LinkButton>}
        </div>
      </div>
      <PendingJoinRequests />
      {isLoading ? <Loading /> : error ? <ErrorState error={error} /> : <Card><NodeTable nodes={data?.nodes ?? []} /></Card>}
    </div>
  );
}
