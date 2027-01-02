import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import type { KubePod } from "@/api/types";
import { Button, Card, ErrorState, inputClass, Loading } from "@/components/ui";
import { usePodLogs } from "./hooks";
import { useLogStream } from "./useLogStream";

/** Keeps the lines that contain the search text, ignoring case. */
export const filterLines = (lines: string[], search: string) => {
  const q = search.trim().toLowerCase();
  return q ? lines.filter((l) => l.toLowerCase().includes(q)) : lines;
};

/** A pod's log: a refreshing tail, or a live stream when Follow is on, with search and download. */
export default function LogsCard({ clusterId, pod, onClose }: { clusterId: number; pod: KubePod; onClose: () => void }) {
  const [container, setContainer] = useState(pod.containers[0] ?? "");
  const [tail, setTail] = useState(200);
  const [follow, setFollow] = useState(false);
  const [previous, setPrevious] = useState(false);
  const [search, setSearch] = useState("");
  const streaming = follow || previous;
  const polled = usePodLogs(clusterId, streaming ? null : pod, container, tail);
  const stream = useLogStream(clusterId, pod, { container, tail, follow, previous }, streaming);

  const all = streaming ? stream.lines : (polled.data ?? "").split("\n").filter((l, i, a) => l !== "" || i < a.length - 1);
  const shown = filterLines(all, search);
  const box = useRef<HTMLPreElement>(null);
  useEffect(() => {
    if (follow && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [follow, shown.length]);

  const download = () => {
    const url = URL.createObjectURL(new Blob([all.join("\n") + "\n"], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${pod.namespace}-${pod.name}${container ? `-${container}` : ""}.log`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Card title={`Logs: ${pod.namespace}/${pod.name}`} action={<Button variant="outline" onClick={onClose}>Close</Button>}>
      <div className="mb-3 flex flex-wrap items-end gap-3 text-sm">
        {pod.containers.length > 1 && (
          <label>Container
            <select className={inputClass} value={container} onChange={(e) => setContainer(e.target.value)}>
              {pod.containers.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
        )}
        <label>Lines
          <select className={inputClass} value={tail} onChange={(e) => setTail(Number(e.target.value))}>
            {[100, 200, 500, 1000].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <label>Search
          <input className={inputClass} value={search} placeholder="Filter lines" onChange={(e) => setSearch(e.target.value)} />
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={follow} disabled={previous} onChange={(e) => setFollow(e.target.checked)} /> Follow
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={previous} disabled={follow} onChange={(e) => setPrevious(e.target.checked)} /> Previous container
        </label>
        <Button variant="outline" aria-label="Download log" onClick={download} disabled={all.length === 0}><Download size={14} /> Download</Button>
      </div>
      {streaming && (
        <p className="mb-2 text-xs text-slate-400" role="status">
          {stream.status === "connecting" ? "Connecting..." : stream.status === "live" ? "Live" : stream.status === "error" ? "Stopped" : "Finished"}
          {stream.note ? `. ${stream.note}` : ""}
          {search.trim() ? ` Showing ${shown.length} of ${all.length} lines.` : ""}
        </p>
      )}
      {!streaming && polled.isLoading ? <Loading /> : !streaming && polled.error ? <ErrorState error={polled.error} /> : (
        <pre ref={box} aria-label="pod logs" className="max-h-96 overflow-auto rounded-md bg-slate-950 p-3 font-mono text-xs text-slate-200 whitespace-pre-wrap break-all">
          {shown.length > 0 ? shown.join("\n") : "(no output)"}
        </pre>
      )}
    </Card>
  );
}
