import { Link } from "react-router-dom";
import { useAuth } from "@/auth/AuthContext";
import { useNodes } from "@/api/hooks";
import BlinkLed from "@/components/BlinkLed";
import { Card, ErrorState, LinkButton, Loading } from "@/components/ui";
import { usableNodes } from "./catalog";

/** Blink an LED: wire it, set up the pin, switch it from the browser. */
export default function LedProject() {
  const { can } = useAuth();
  const nodesQ = useNodes();
  if (nodesQ.isLoading) return <Loading />;
  if (nodesQ.error) return <ErrorState error={nodesQ.error} />;
  const nodes = usableNodes(nodesQ.data?.nodes ?? []);

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <Link className="text-sm text-slate-500 hover:underline" to="/projects">← All projects</Link>
        <h1 className="mt-1 text-2xl font-bold">Blink an LED</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Your node has pins you can switch on and off from software. Wire an LED to one and control it from this page.
        </p>
      </div>
      {nodes.length === 0 ? (
        <Card>
          <p className="text-sm">You need a node first. It takes one command to add.</p>
          <div className="mt-3">{can("admin") ? <LinkButton to="/nodes/add">Add a node</LinkButton> : <p className="text-sm text-slate-500">Ask an administrator to add one.</p>}</div>
        </Card>
      ) : (
        <Card title="Wire it and switch it"><BlinkLed nodes={nodes} /></Card>
      )}
    </div>
  );
}
