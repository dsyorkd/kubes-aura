import { useEffect, useState } from "react";
import { streamEvents } from "@/api/client";
import type { KubePod } from "@/api/types";

/** Most lines kept in the browser; older ones scroll away so a chatty pod cannot grow the page without bound. */
export const MAX_LOG_LINES = 5000;
const FLUSH_MS = 250; // lines are shown in batches so a busy log does not re-render the page for every line

export type LogStatus = "connecting" | "live" | "ended" | "error";

export const logStreamPath = (id: number, pod: KubePod, o: { container: string; tail: number; follow: boolean; previous: boolean }) =>
  `/clusters/${id}/k8s/pods/${pod.namespace}/${pod.name}/logs/stream?tail=${o.tail}&follow=${o.follow}`
  + `${o.previous ? "&previous=true" : ""}${o.container ? `&container=${encodeURIComponent(o.container)}` : ""}`;

/** Appends lines and drops the oldest past the cap. */
export function appendLines(have: string[], more: string[], max = MAX_LOG_LINES): string[] {
  const all = have.concat(more);
  return all.length > max ? all.slice(all.length - max) : all;
}

/** Streams a pod's log while enabled. Changing any option starts over; turning it off stops the request. */
export function useLogStream(
  id: number, pod: KubePod, o: { container: string; tail: number; follow: boolean; previous: boolean }, enabled: boolean,
) {
  const [lines, setLines] = useState<string[]>([]);
  const [status, setStatus] = useState<LogStatus>("connecting");
  const [note, setNote] = useState("");
  const { container, tail, follow, previous } = o;

  useEffect(() => {
    if (!enabled) return;
    const abort = new AbortController();
    let buffer: string[] = [];
    const flush = () => {
      if (buffer.length === 0) return;
      const batch = buffer;
      buffer = [];
      setLines((have) => appendLines(have, batch));
    };
    const timer = setInterval(flush, FLUSH_MS);
    setLines([]);
    setStatus("connecting");
    setNote("");
    streamEvents(logStreamPath(id, pod, { container, tail, follow, previous }), (line) => {
      setStatus("live");
      buffer.push(line);
    }, abort.signal).then((why) => {
      flush();
      if (why === "stopped") return;
      setStatus("ended");
      setNote(why === "time-limit" ? "Stopped after 30 minutes. Turn Follow off and on to keep watching."
        : why === "dropped" ? "The connection dropped." : "");
    }).catch((e: unknown) => {
      flush();
      setStatus("error");
      setNote(e instanceof Error ? e.message : "The log stream failed.");
    });
    return () => { abort.abort(); clearInterval(timer); };
  }, [enabled, id, pod.namespace, pod.name, container, tail, follow, previous]); // eslint-disable-line react-hooks/exhaustive-deps -- the pod object itself changes on every refresh

  return { lines, status, note };
}
