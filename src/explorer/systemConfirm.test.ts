import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/api/client";

const asked = vi.hoisted(() => ({ answer: true, messages: [] as string[] }));
vi.mock("@/components/dialogs", () => ({
  confirmDialog: vi.fn(async (spec: { message: string }) => { asked.messages.push(spec.message); return asked.answer; }),
}));

import { CONFIRM_HEADER, isSystemHold, withSystemConfirm } from "./systemConfirm";

const hold = (namespaces: string[]) => new ApiError(409, "held", "system_namespace", true, namespaces);

describe("withSystemConfirm", () => {
  beforeEach(() => { asked.answer = true; asked.messages = []; });

  it("passes an ordinary result straight through without asking", async () => {
    const run = vi.fn(async () => "done");
    expect(await withSystemConfirm(run)).toBe("done");
    expect(asked.messages).toEqual([]);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("asks when the controller holds the change and repeats it with the namespaces named", async () => {
    const run = vi.fn(async (h?: HeadersInit) => {
      if (!h) throw hold(["kube-system"]);
      return "done";
    });
    expect(await withSystemConfirm(run)).toBe("done");
    expect(asked.messages[0]).toContain("kube-system belongs to Kubernetes itself");
    expect(run).toHaveBeenLastCalledWith({ [CONFIRM_HEADER]: "kube-system" });
  });

  it("names every namespace when a change touches several", async () => {
    const run = vi.fn(async (h?: HeadersInit) => {
      if (!h) throw hold(["kube-public", "kube-system"]);
      return "ok";
    });
    await withSystemConfirm(run);
    expect(run).toHaveBeenLastCalledWith({ [CONFIRM_HEADER]: "kube-public, kube-system" });
    expect(asked.messages[0]).toContain("belong to Kubernetes itself");
  });

  it("explains a target the controller could not read, and confirms it as unknown", async () => {
    const run = vi.fn(async (h?: HeadersInit) => {
      if (!h) throw hold(["unknown"]);
      return "ok";
    });
    await withSystemConfirm(run);
    expect(asked.messages[0]).toContain("could not tell which namespace");
    expect(run).toHaveBeenLastCalledWith({ [CONFIRM_HEADER]: "unknown" });
  });

  it("changes nothing when the person declines", async () => {
    asked.answer = false;
    const run = vi.fn(async () => { throw hold(["kube-system"]); });
    expect(await withSystemConfirm(run)).toBeUndefined();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("does not treat other errors, or other conflicts, as a hold", async () => {
    const other = new ApiError(409, "conflict", "existing_data");
    expect(isSystemHold(other)).toBe(false);
    await expect(withSystemConfirm(async () => { throw other; })).rejects.toBe(other);
    await expect(withSystemConfirm(async () => { throw new ApiError(500, "boom"); })).rejects.toThrow("boom");
    expect(asked.messages).toEqual([]);
  });
});
