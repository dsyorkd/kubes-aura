import { useNodes } from "@/api/hooks";
import NodeTable from "@/components/NodeTable";
import { Card, ErrorState, Loading } from "@/components/ui";

export default function Nodes() {
  const { data, isLoading, error } = useNodes();
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Nodes</h1>
      {isLoading ? <Loading /> : error ? <ErrorState error={error} /> : <Card><NodeTable nodes={data?.nodes ?? []} /></Card>}
    </div>
  );
}
