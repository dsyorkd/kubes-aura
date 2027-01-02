import { describe, expect, it } from "vitest";
import { takeEvents } from "./sse";

describe("takeEvents", () => {
  it("reads data events and keeps blank log lines", () => {
    const { events, rest } = takeEvents("data: one\n\ndata: \n\ndata: three\r\n\n");
    expect(events.map((e) => e.data)).toEqual(["one", "", "three"]);
    expect(rest).toBe("");
  });

  it("holds back an unfinished event until the rest arrives", () => {
    const first = takeEvents("data: par");
    expect(first.events).toEqual([]);
    expect(takeEvents(first.rest + "tial\n\n").events[0].data).toBe("partial");
  });

  it("ignores keep-alive comments and reports the end event", () => {
    const { events } = takeEvents(": ping\n\nevent: end\ndata: time-limit\n\n");
    expect(events).toEqual([{ event: "end", data: "time-limit" }]);
  });
});
