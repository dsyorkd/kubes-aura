import { describe, expect, it } from "vitest";
import { webDbObjects } from "./k8sdeploy";
import { monitoringObjects } from "./k8smonitoring";
import { failoverObjects } from "./k8sfailover";
import { piholeObjects } from "./k8spihole";

/** Every image a manifest starts, found wherever it sits in the objects. */
const imagesOf = (objects: object[]) => [...JSON.stringify(objects).matchAll(/"image":"([^"]+)"/g)].map((m) => m[1]);

describe("images in the cluster manifests", () => {
  it("are all pinned to a digest, with the readable tag kept beside it", () => {
    const all = [
      ...imagesOf(webDbObjects({ project: "web-db-lb", webReplicas: 2, database: "app", user: "app", password: "s3cretpass", webPort: 8082 })),
      ...imagesOf(piholeObjects({ project: "pihole", password: "longenough", timezone: "America/Chicago", webPort: 8081, dnsPort: 5300 })),
      ...imagesOf(monitoringObjects({ project: "monitoring", password: "longenough", grafanaPort: 3000 })),
      ...imagesOf(failoverObjects({ project: "failover-lab", replicas: 3, port: 8085 })),
    ];
    expect(all.length).toBeGreaterThanOrEqual(6);
    for (const image of all) expect(image).toMatch(/^[a-z0-9./-]+:[A-Za-z0-9._-]+@sha256:[0-9a-f]{64}$/);
  });
});
