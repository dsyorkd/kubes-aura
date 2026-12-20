import { describe, expect, it } from "vitest";
import type { AppStatus } from "@/api/types";
import { dbSettings, formProblems, nextStep, siteUrl, summary, webSettings } from "./webdb";

const ok = { dbNodeId: 1, webNodeId: 2, database: "shop", user: "app", webPort: "8082" };

describe("web + database form", () => {
  it("accepts a sensible plan", () => expect(formProblems(ok)).toEqual([]));
  it("needs two different nodes", () => {
    expect(formProblems({ ...ok, webNodeId: 1 })).toHaveLength(1);
    expect(formProblems({ ...ok, dbNodeId: 0 })).toHaveLength(1);
    expect(formProblems({ ...ok, webNodeId: 0 })).toHaveLength(1);
  });
  it("checks names and the port", () => {
    expect(formProblems({ ...ok, database: "Shop; DROP" })).toHaveLength(1);
    expect(formProblems({ ...ok, user: "1bad" })).toHaveLength(1);
    expect(formProblems({ ...ok, webPort: "0" })).toHaveLength(1);
  });
  it("points the web app at the database", () => {
    expect(dbSettings(ok)).toEqual({ database: "shop", user: "app" });
    expect(webSettings(ok, "10.0.0.5", "pw")).toEqual({ db_host: "10.0.0.5", db_name: "shop", db_user: "app", db_password: "pw", web_port: "8082" });
  });
});

describe("build order", () => {
  it("waits for the database before starting the web app", () => {
    expect(nextStep("deploying", "not_deployed", true)).toBe("wait");
    expect(nextStep(undefined, undefined, true)).toBe("wait");
    expect(nextStep("running", "not_deployed", true)).toBe("deploy-web");
    expect(nextStep("running", undefined, true)).toBe("deploy-web");
  });
  it("does nothing when there is no plan or the web app already exists", () => {
    expect(nextStep("running", "not_deployed", false)).toBe("idle");
    expect(nextStep("running", "deploying", true)).toBe("idle");
    expect(nextStep("running", "failed", true)).toBe("idle");
  });
});

describe("site helpers", () => {
  const web: AppStatus = { app: "wordpress", node_id: 2, phase: "running", endpoints: [{ name: "web", port: 8080, protocol: "tcp" }] };
  it("builds the site URL", () => {
    expect(siteUrl("10.0.0.6", web)).toBe("http://10.0.0.6:8080/");
    expect(siteUrl("10.0.0.6", { ...web, endpoints: [{ name: "web", port: 80, protocol: "tcp" }] })).toBe("http://10.0.0.6/");
    expect(siteUrl("10.0.0.6")).toBeUndefined();
  });
  it("summarises", () => {
    expect(summary("running", "running")).toBe("Both are running");
    expect(summary("failed", "deploying")).toBe("Something went wrong");
    expect(summary("deploying", undefined)).toBe("Installing…");
    expect(summary("running", "not_deployed")).toBe("The database is running");
  });
});
