import { Link } from "react-router-dom";
import { useNodes } from "@/api/hooks";
import { useAuth } from "@/auth/AuthContext";
import NodeTable from "@/components/NodeTable";
import { Button, Card, ErrorState, Loading } from "@/components/ui";

export default function Nodes() {
  const { data, isLoading, error } = useNodes();
  const { can } = useAuth();
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Nodes</h1>
        <div className="flex gap-2">
          {can("operator") && <Link to="/nodes/new"><Button variant="outline" type="button">Register manually</Button></Link>}
          {can("admin") && <Link to="/nodes/add"><Button type="button">Add node</Button></Link>}
        </div>
      </div>
      {isLoading ? <Loading /> : error ? <ErrorState error={error} /> : <Card><NodeTable nodes={data?.nodes ?? []} /></Card>}
    </div>
  );
}
