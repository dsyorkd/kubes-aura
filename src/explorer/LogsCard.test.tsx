import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import type { KubePod } from "@/api/types";
import LogsCard, { filterLines } from "./LogsCard";
import { appendLines, logStreamPath } from "./useLogStream";

const pod = { name: "web-1", namespace: "default", containers: ["app", "side"] } as KubePod;

describe("log helpers", () => {
  it("filters lines without regard to case and keeps all when the search is empty", () => {
    const lines = ["GET /ok", "ERROR boom", "get /again"];
    expect(filterLines(lines, "error")).toEqual(["ERROR boom"]);
    expect(filterLines(lines, "  ")).toEqual(lines);
  });

  it("keeps only the newest lines past the cap", () => {
    expect(appendLines(["a", "b"], ["c", "d"], 3)).toEqual(["b", "c", "d"]);
  });

  it("builds the stream path with the chosen options", () => {
    expect(logStreamPath(4, pod, { container: "app", tail: 200, follow: true, previous: false }))
      .toBe("/clusters/4/k8s/pods/default/web-1/logs/stream?tail=200&follow=true&container=app");
    expect(logStreamPath(4, pod, { container: "a b", tail: 50, follow: false, previous: true }))
      .toContain("&previous=true&container=a%20b");
  });
});

describe("LogsCard", () => {
  it("offers follow, previous container, search and download", () => {
    const qc = new QueryClient();
    qc.setQueryData(["clusters", 4, "k8s", "logs", "default", "web-1", "app", 200], "line one\nline two\n");
    const html = renderToString(
      <QueryClientProvider client={qc}><LogsCard clusterId={4} pod={pod} onClose={() => undefined} /></QueryClientProvider>,
    );
    expect(html).toContain("Follow");
    expect(html).toContain("Previous container");
    expect(html).toContain("Filter lines");
    expect(html).toContain("Download");
    expect(html).toContain("line one");
  });
});
