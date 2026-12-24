import { describe, expect, it } from "vitest";
import { messageOf, removeInOrder } from "./removeInOrder";

describe("removeInOrder", () => {
  it("runs one job at a time, in order", async () => {
    const log: string[] = [];
    const res = await removeInOrder(["lb", "web", "db"], async (j) => { log.push(`start ${j}`); await Promise.resolve(); log.push(`end ${j}`); });
    expect(res).toBeNull();
    expect(log).toEqual(["start lb", "end lb", "start web", "end web", "start db", "end db"]);
  });
  it("stops at the first failure so the database is not removed while the front door is still there", async () => {
    const ran: string[] = [];
    const res = await removeInOrder(["lb", "web", "db"], async (j) => { ran.push(j); if (j === "web") throw new Error("node down"); });
    expect(ran).toEqual(["lb", "web"]);
    expect(res).toMatchObject({ failed: "web", notRun: ["db"] });
    expect(messageOf(res?.error)).toBe("node down");
  });
});
