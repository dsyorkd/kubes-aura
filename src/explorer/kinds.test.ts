import { describe, expect, it } from "vitest";
import type { KubeResourceType } from "@/api/types";
import { canRestart, canScale, groupKinds, isNodes } from "./kinds";

const t = (group: string, resource: string): KubeResourceType => ({ group, version: "v1", resource, kind: resource, namespaced: true, verbs: ["get", "list"] });

describe("kinds", () => {
  it("puts common kinds first, once each, and keeps CRDs after", () => {
    const { common, other } = groupKinds([t("traefik.io", "ingressroutes"), t("", "services"), t("apps", "deployments"), t("", "pods"), t("networking.k8s.io", "ingresses"), t("extensions", "ingresses")]);
    expect(common.map((k) => k.resource)).toEqual(["pods", "deployments", "services", "ingresses"]);
    expect(common.at(-1)?.group).toBe("networking.k8s.io");
    expect(other.map((k) => k.resource)).toEqual(["ingressroutes", "ingresses"]);
  });
  it("knows what can be scaled, restarted and cordoned", () => {
    expect(canScale({ group: "apps", version: "v1", resource: "deployments" })).toBe(true);
    expect(canScale({ group: "apps", version: "v1", resource: "daemonsets" })).toBe(false);
    expect(canRestart({ group: "apps", version: "v1", resource: "daemonsets" })).toBe(true);
    expect(isNodes({ group: "", version: "v1", resource: "nodes" })).toBe(true);
  });
});
