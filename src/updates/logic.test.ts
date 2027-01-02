import { describe, expect, it } from "vitest";
import { nodeFraction, nodeState, overallTone, rolloutProgress, ageWords, canRelease, canRollBackCluster, focusConfirmation, clusterRollbackHolds, k3sMinor, rollbackConfirmed, canRollback, canStart, confirmationsNeeded, invalidatesPlan, nodeLine, pickRollout, requestOf, rolloutsToShow, rolloutActions, stepSummary, unansweredAsks } from "./logic";
import type { NodeState } from "./logic";
import type { NodeProgress, Rollout, UpdateFacts, UpdatePlanView, UpdateStep } from "./types";

const step = (node: string, extra: Partial<UpdateStep> = {}): UpdateStep => ({
  node, packages: true, k3s: false, reboot: false, skip_kernel: false, irreversible: false, no_restore_point: false, needs_ask: null, no_rollback: null, reason: "", ...extra,
});
const ns = (node: string, extra: Partial<NodeProgress> = {}): NodeProgress => ({ step: step(node), phase: 0, ...extra });
const rollout = (extra: Partial<Rollout> = {}): Rollout => ({ id: "ro-1", status: "running", cluster: "home", nodes: [], cursor: 0, ...extra });
const view = (steps: UpdateStep[], facts: Partial<UpdateFacts>[] = [], refusals: { node: string; reason: string }[] = []): UpdatePlanView => ({
  cluster: "home", facts: facts as UpdateFacts[], plan: { batches: [{ cluster: "home", steps }], refusals, warnings: null }, warnings: null,
});

describe("node lines", () => {
  it("says where each node is", () => {
    const r = rollout({ cursor: 1 });
    expect(nodeLine(ns("a", { phase: 11 }), 0, r).label).toBe("Done");
    expect(nodeLine(ns("b", { phase: 4, in_flight: "packages" }), 1, r).label).toBe("Updating: packages");
    expect(nodeLine(ns("c"), 2, r).label).toBe("Waiting");
    expect(nodeLine(ns("b", { err: "etcd down" }), 1, rollout({ status: "paused", cursor: 1 }))).toEqual({ label: "Stopped: etcd down", tone: "red" });
    expect(nodeLine(ns("b"), 1, rollout({ status: "paused", cursor: 1 })).label).toBe("Next, after you resume");
    expect(nodeLine(ns("a", { rolled_back: true }), 0, r).label).toBe("Rolled back");
    expect(nodeLine(ns("a", { skipped: true }), 0, r).label).toBe("Skipped");
    expect(nodeLine(ns("a", { released: true }), 0, r).label).toBe("Let go (not rolled back)");
    expect(nodeLine(ns("a", { rollback_active: true }), 0, r).label).toBe("Rolling back");
  });
});

describe("what can be done", () => {
  it("offers pause only while running and resume, skip and stop while paused", () => {
    expect(rolloutActions("running")).toEqual(["pause", "abort"]);
    expect(rolloutActions("paused")).toEqual(["resume", "skip", "abort"]);
    expect(rolloutActions("done")).toEqual([]);
    expect(rolloutActions("aborted")).toEqual([]);
  });
  it("offers a rollback for a changed node and releasing only after the update ended", () => {
    expect(canRollback(ns("a"), "paused")).toBe(false);
    expect(canRollback(ns("a", { changed: true }), "paused")).toBe(true);
    expect(canRollback(ns("a", { changed: true }), "aborted")).toBe(true);
    expect(canRollback(ns("a", { changed: true }), "running")).toBe(false); // the controller refuses it while the update runs
    expect(canRollback(ns("a", { changed: true }), "done")).toBe(true); // a finished update keeps its restore points
    expect(canRollback(ns("a", { changed: true, released: true }), "done")).toBe(false);
    expect(canRollback(ns("a", { changed: true, rolled_back: true }), "done")).toBe(false);
    expect(canRollback(ns("a", { changed: true, rolled_back: true }), "paused")).toBe(false);
    expect(canRelease(ns("a", { changed: true }), "paused")).toBe(false);
    expect(canRelease(ns("a", { changed: true }), "aborted")).toBe(true);
    expect(canRelease(ns("a", { changed: true, released: true }), "done")).toBe(false);
  });
  it("says what the soak wait is for", () => {
    expect(nodeLine(ns("a", { in_flight: "soak" }), 0, { status: "running", cursor: 0 }).label).toBe("Updating: watching that it stays healthy");
  });
  it("keeps an older update on screen while it still holds a changed node", () => {
    const held = rollout({ id: "held", status: "aborted", nodes: [ns("a", { changed: true })] });
    const clean = rollout({ id: "clean", status: "done", nodes: [ns("b", { changed: true, released: true })] });
    const live = rollout({ id: "live", status: "running" });
    expect(rolloutsToShow([live, clean, held]).map((r) => r.id)).toEqual(["live", "held"]);
    expect(rolloutsToShow([clean]).map((r) => r.id)).toEqual(["clean"]);
    expect(rolloutsToShow([])).toEqual([]);
  });
  it("sends the restart and K3s minor choices, and treats the restart ask as answered when allowed", () => {
    const form = { cluster: "home", scope: "all" as const, targetK3s: "", allowLowQuorum: false, autoRollbackFailing: false, autoReboot: true, allowMinorK3s: true, api: false, netboot: {}, migrations: {}, noRollback: {} };
    expect(requestOf(form)).toMatchObject({ auto_reboot: true, allow_minor_k3s: true });
    const v = { cluster: "home", facts: [], warnings: null, plan: { refusals: null, warnings: null, batches: [{ cluster: "home", steps: [step("a", { needs_ask: ["reboot"] })] }] } };
    expect(unansweredAsks(v, false)[0]).toContain("restarts are not allowed yet");
    expect(unansweredAsks(v, true)).toEqual([]);
  });
  it("drops the plan on screen when a choice it was made from changes", () => {
    for (const k of ["cluster", "scope", "targetK3s", "allowLowQuorum", "allowMinorK3s", "autoReboot"]) expect(invalidatesPlan({ [k]: 1 })).toBe(true);
    expect(invalidatesPlan({ api: true })).toBe(false);
    expect(invalidatesPlan({ netboot: { a: true } })).toBe(false);
  });
  it("always says whether restarts are allowed, because the controller reads a missing value as yes", () => {
    const base = { cluster: "home", scope: "security" as const, targetK3s: "", allowLowQuorum: false, autoRollbackFailing: false, autoReboot: false, allowMinorK3s: false, api: false, netboot: {}, migrations: {}, noRollback: {} };
    const off = requestOf(base);
    expect(off.auto_reboot).toBe(false);
    expect(JSON.parse(JSON.stringify(off))).toHaveProperty("auto_reboot", false);
    expect(requestOf({ ...base, autoReboot: true }).auto_reboot).toBe(true);
    // every other option is false when left out, so leaving it out says the same as no
    const json = JSON.parse(JSON.stringify(off));
    for (const k of ["allow_low_quorum", "allow_minor_k3s", "auto_rollback_failing", "confirmed_api_host"]) expect(json[k] ?? false).toBe(false);
  });
  it("counts the waiting packages when the plan has no names", () => {
    expect(stepSummary(step("a"), { security_updates: 2, other_updates: 5, unknown_updates: 1 })).toBe("upgrade all 8 waiting packages");
  });
  it("shows the running update, else the newest", () => {
    const old = rollout({ id: "old", status: "done" });
    const live = rollout({ id: "live", status: "paused" });
    expect(pickRollout([old, live])?.id).toBe("live");
    expect(pickRollout([old])?.id).toBe("old");
    expect(pickRollout(null)).toBeUndefined();
  });
});

describe("plans", () => {
  it("summarises a step, naming how many security packages it takes", () => {
    expect(stepSummary(step("a", { reboot: true }))).toBe("upgrade packages, restart");
    expect(stepSummary(step("a", { package_names: ["openssl", "libc6"], k3s: true }))).toBe("upgrade 2 security packages, upgrade K3s");
    expect(stepSummary(step("a", { package_names: ["openssl"] }))).toBe("upgrade 1 security package");
  });

  it("asks for the confirmations the plan and the nodes call for", () => {
    const v = view(
      [step("api", { needs_ask: ["this node serves the UI and API; it goes last and the UI disconnects"] }), step("pi-01"), step("db")],
      [
        { name: "api" }, { name: "pi-01", netboot: true },
        { name: "db", data_migrating: ["postgresql-16"], security_data_migrating: [] },
      ],
      [{ node: "old", reason: "cannot save a restore point (old versions or disk space); confirm to proceed with no rollback" }],
    );
    const c = confirmationsNeeded(v, "security");
    expect(c.api).toBe(true);
    expect(c.netboot).toEqual(["pi-01"]);
    expect(c.migrations).toEqual([]); // not a security update, so not part of this scope
    expect(c.noRollback).toEqual(["old"]);
    expect(confirmationsNeeded(v, "all").migrations).toEqual([{ node: "db", packages: ["postgresql-16"] }]);
  });

  it("does not start until what was asked is answered", () => {
    const form = { cluster: "home", scope: "all" as const, targetK3s: "", allowLowQuorum: false, autoRollbackFailing: false, autoReboot: false, allowMinorK3s: false, api: false, netboot: {}, migrations: {}, noRollback: {} };
    const v = view([step("pi-01"), step("db")], [{ name: "pi-01", netboot: true }, { name: "db", data_migrating: ["postgresql-16"] }]);
    expect(canStart(v, form)).toMatch(/pi-01 first/);
    expect(canStart(v, { ...form, netboot: { "pi-01": true } })).toMatch(/data-migrating packages on db/);
    expect(canStart(v, { ...form, netboot: { "pi-01": true }, migrations: { db: true } })).toBeNull();
    expect(canStart(view([]), form)).toMatch(/Nothing to update/);
    expect(unansweredAsks(view([step("a", { needs_ask: ["reboot"] })]))).toEqual(["a: restarts it, and restarts are not allowed yet (tick the restart box and show the plan again)"]);
    expect(canStart(view([step("a", { needs_ask: ["reboot"] })]), form)).toMatch(/still asks/);
  });

  it("sends only the choices that were made, and always the restart choice", () => {
    const form = { cluster: "home", scope: "security" as const, targetK3s: " v1.34.13+k3s1 ", allowLowQuorum: false, autoRollbackFailing: true, autoReboot: false, allowMinorK3s: false, api: false, netboot: { a: true, b: false }, migrations: {}, noRollback: {} };
    expect(requestOf(form)).toEqual({
      cluster: "home", scope: "security", target_k3s: "v1.34.13+k3s1", allow_low_quorum: undefined, auto_rollback_failing: true,
      confirmed_api_host: undefined, auto_reboot: false, confirmed_netboot: { a: true }, confirmed_migrations: undefined, accept_no_rollback: undefined,
    });
  });
});

describe("putting a whole cluster back", () => {
  const k3sNs = (extra: Partial<NodeProgress> = {}): NodeProgress =>
    ns("s1", { step: step("s1", { k3s: true }), changed: true, restore: { k3s_ref: "ro-1", k3s_version: "v1.34.12+k3s1" }, ...extra });
  const ended = (extra: Partial<Rollout> = {}) => rollout({ status: "done", settings: { target_k3s: "v1.35.2+k3s1" }, nodes: [k3sNs()], ...extra });

  it("reads the minor version", () => {
    expect(k3sMinor("v1.34.12+k3s1")).toBe("1.34");
    expect(k3sMinor("1.35.0")).toBe("1.35");
    expect(k3sMinor("")).toBe("");
    expect(k3sMinor(undefined)).toBe("");
  });

  it("is offered only for an ended update that moved a minor version and still holds the restore point", () => {
    expect(canRollBackCluster(ended())).toBe(true);
    expect(canRollBackCluster(ended({ status: "aborted" }))).toBe(true);
    expect(canRollBackCluster(ended({ status: "running" }))).toBe(false);
    expect(canRollBackCluster(ended({ status: "paused" }))).toBe(false);
    expect(canRollBackCluster(ended({ settings: { target_k3s: "v1.34.13+k3s1" } }))).toBe(false); // a patch update: nodes roll back one by one
    expect(canRollBackCluster(ended({ settings: {} }))).toBe(true); // target unknown: the controller's plan decides
    expect(canRollBackCluster(ended({ nodes: [k3sNs({ rolled_back: true })] }))).toBe(false);
    expect(canRollBackCluster(ended({ nodes: [k3sNs({ released: true })] }))).toBe(false);
    expect(canRollBackCluster(ended({ nodes: [ns("w1", { changed: true })] }))).toBe(false); // packages only
    expect(canRollBackCluster(ended({ minor_back: { phase: "done", restore: "s1", snapshot_unix: 1 } }))).toBe(false);
    expect(canRollBackCluster(ended({ minor_back: { phase: "cancelled", restore: "s1", snapshot_unix: 1 } }))).toBe(true);
  });

  it("holds the nodes while it runs or has stopped", () => {
    expect(clusterRollbackHolds(ended({ minor_back: { phase: "running", restore: "s1", snapshot_unix: 1 } }))).toBe(true);
    expect(clusterRollbackHolds(ended({ minor_back: { phase: "failed", restore: "s1", snapshot_unix: 1 } }))).toBe(true);
    expect(clusterRollbackHolds(ended({ minor_back: { phase: "done", restore: "s1", snapshot_unix: 1 } }))).toBe(false);
    expect(clusterRollbackHolds(ended())).toBe(false);
  });

  it("is confirmed only by the cluster's name, exactly", () => {
    expect(rollbackConfirmed("home", { type_to_confirm: "home" })).toBe(true);
    expect(rollbackConfirmed(" home ", { type_to_confirm: "home" })).toBe(true);
    expect(rollbackConfirmed("Home", { type_to_confirm: "home" })).toBe(false);
    expect(rollbackConfirmed("", { type_to_confirm: "home" })).toBe(false);
  });

  it("says how long ago the snapshot was taken", () => {
    expect(ageWords(30)).toBe("a minute");
    expect(ageWords(600)).toBe("10 minutes");
    expect(ageWords(3 * 3600)).toBe("3 hours");
    expect(ageWords(3 * 86400)).toBe("3 days");
  });
});

describe("focusConfirmation", () => {
  it("focuses the field once it exists and does nothing before", () => {
    let focused = 0;
    focusConfirmation({ focus: () => { focused++; } });
    expect(focused).toBe(1);
    expect(() => focusConfirmation(null)).not.toThrow();
  });
});

describe("progress of an update", () => {
  const r = (extra: Partial<Rollout> = {}) => rollout({ cursor: 1, ...extra });
  const counts = (o: Partial<Record<NodeState, number>>) => ({ done: 0, updating: 0, failed: 0, waiting: 0, skipped: 0, rolledBack: 0, rollingBack: 0, ...o });

  it("gives a node its share of the eleven steps, and nothing when it was skipped or is not updated any more", () => {
    expect(nodeFraction(ns("a"), "waiting")).toBe(0);
    expect(nodeFraction(ns("a", { phase: 11 }), "done")).toBe(1);
    expect(nodeFraction(ns("a", { phase: 5 }), "updating")).toBeCloseTo(5 / 11);
    expect(nodeFraction(ns("a", { phase: 3 }), "skipped")).toBe(0);
    expect(nodeFraction(ns("a", { phase: 11 }), "rolledBack")).toBe(0);
    expect(nodeFraction(ns("a", { phase: 11 }), "rollingBack")).toBe(0);
    expect(nodeFraction(ns("a", { phase: 99 }), "updating")).toBe(1);
  });

  it("puts each node in the state its line says, in the same order as nodeLine", () => {
    const run = r();
    expect(nodeState(ns("a", { phase: 11 }), 0, run)).toBe("done");
    expect(nodeState(ns("b", { phase: 4 }), 1, run)).toBe("updating");
    expect(nodeState(ns("b", { phase: 4, err: "etcd down" }), 1, run)).toBe("failed");
    expect(nodeState(ns("b", { rollback_err: "no space" }), 1, run)).toBe("failed");
    expect(nodeState(ns("c"), 2, run)).toBe("waiting");
    expect(nodeState(ns("b", { phase: 4 }), 1, r({ status: "paused" }))).toBe("waiting"); // paused: nothing is being updated
    expect(nodeState(ns("a", { skipped: true }), 0, run)).toBe("skipped");
    expect(nodeState(ns("a", { phase: 11, rolled_back: true }), 0, run)).toBe("rolledBack");
    expect(nodeState(ns("a", { phase: 11, changed: true, rollback_active: true }), 0, run)).toBe("rollingBack"); // being put back: not done
    expect(nodeState(ns("a", { phase: 11, changed: true, released: true }), 0, run)).toBe("done"); // updated fine, its restore point let go
    // Whatever nodeLine says about a node, the state agrees with it.
    const says: [Partial<NodeProgress>, string, NodeState][] = [
      [{ phase: 11, rollback_active: true }, "Rolling back", "rollingBack"], [{ phase: 11, rolled_back: true }, "Rolled back", "rolledBack"],
      [{ skipped: true }, "Skipped", "skipped"], [{ phase: 11, released: true }, "Let go (not rolled back)", "done"], [{ phase: 11 }, "Done", "done"],
    ];
    for (const [extra, label, state] of says) {
      expect(nodeLine(ns("a", extra), 0, run).label).toBe(label);
      expect(nodeState(ns("a", extra), 0, run)).toBe(state);
    }
  });

  it("adds the nodes up into one fraction and a count per state", () => {
    const p = rolloutProgress(r({ nodes: [ns("a", { phase: 11 }), ns("b", { phase: 5.5 }), ns("c"), ns("d")] }));
    expect(p.total).toBe(4);
    expect(p.counts).toEqual(counts({ done: 1, updating: 1, waiting: 2 }));
    expect(p.fraction).toBeCloseTo((1 + 0.5) / 4);
    expect(p.allDone).toBe(false);
    expect(rolloutProgress(r({ nodes: null }))).toEqual({ fraction: 0, counts: counts({}), total: 0, allDone: false });
  });

  it("does not count a skipped node as finished: a finished update with one skipped is not 100% and not green", () => {
    const run = r({ status: "done", cursor: 3, nodes: [ns("a", { phase: 11, changed: true }), ns("b", { phase: 11, changed: true }), ns("c", { skipped: true }), ns("d", { phase: 11, changed: true })] });
    const p = rolloutProgress(run);
    expect(p.counts).toEqual(counts({ done: 3, skipped: 1 }));
    expect(p.fraction).toBe(0.75);
    expect(p.allDone).toBe(false);
    expect(overallTone(run, p)).toBe("warn");
  });

  it("does not count a rolled back node as finished", () => {
    const run = r({ status: "done", cursor: 2, nodes: [ns("a", { phase: 11, changed: true }), ns("b", { phase: 11, changed: true, rolled_back: true })] });
    const p = rolloutProgress(run);
    expect(p.counts).toEqual(counts({ done: 1, rolledBack: 1 }));
    expect(p.fraction).toBe(0.5);
    expect(overallTone(run, p)).toBe("warn");
  });

  it("counts a node let go after a good update as done, so an update with only those is green", () => {
    const run = r({ status: "done", cursor: 2, nodes: [ns("a", { phase: 11, changed: true, released: true }), ns("b", { phase: 11, changed: true })] });
    const p = rolloutProgress(run);
    expect(p.counts).toEqual(counts({ done: 2 }));
    expect(p.fraction).toBe(1);
    expect(overallTone(run, p)).toBe("ok");
  });

  it("does not count a node that is being rolled back as done", () => {
    const run = r({ status: "done", cursor: 2, nodes: [ns("a", { phase: 11, changed: true }), ns("b", { phase: 11, changed: true, rollback_active: true })] });
    const p = rolloutProgress(run);
    expect(p.counts).toEqual(counts({ done: 1, rollingBack: 1 }));
    expect(p.fraction).toBe(0.5);
    expect(p.allDone).toBe(false);
    expect(overallTone(run, p)).toBe("warn");
  });

  it("shows an update stopped by hand as stopped, not as in progress; red if a node failed", () => {
    const stopped = r({ status: "aborted", nodes: [ns("a", { phase: 11, changed: true }), ns("b", { phase: 4 }), ns("c")] });
    expect(overallTone(stopped, rolloutProgress(stopped))).toBe("warn");
    const failed = r({ status: "aborted", nodes: [ns("a", { phase: 11 }), ns("b", { phase: 4, err: "etcd down" })] });
    expect(overallTone(failed, rolloutProgress(failed))).toBe("bad");
    const going = r({ status: "running", nodes: [ns("a", { phase: 11 }), ns("b", { phase: 4 })] });
    expect(overallTone(going, rolloutProgress(going))).toBe("info");
    const done = r({ status: "done", cursor: 2, nodes: [ns("a", { phase: 11 }), ns("b", { phase: 11 })] });
    expect(overallTone(done, rolloutProgress(done))).toBe("ok");
  });

  it("an update that ends with a mix of states adds up to each state once", () => {
    const run = r({ status: "done", cursor: 6, nodes: [
      ns("a", { phase: 11, changed: true }), ns("b", { skipped: true }), ns("c", { phase: 11, changed: true, rolled_back: true }),
      ns("d", { phase: 11, changed: true, released: true }), ns("e", { phase: 11, changed: true, rollback_active: true }), ns("f", { phase: 4, err: "etcd down" }),
    ] });
    const p = rolloutProgress(run);
    expect(p.counts).toEqual(counts({ done: 2, skipped: 1, rolledBack: 1, rollingBack: 1, failed: 1 }));
    expect(Object.values(p.counts).reduce((a, b) => a + b, 0)).toBe(p.total);
    expect(p.fraction).toBeCloseTo((2 + 4 / 11) / 6);
    expect(overallTone(run, p)).toBe("bad");
  });
});
