import { describe, expect, it } from "vitest";
import { addressDiffers, timeLeft } from "./joinRequests";

describe("join requests", () => {
  it("notices when the reported address is not the source address", () => {
    expect(addressDiffers({ ip_address: "10.0.0.5", remote_addr: "10.0.0.5" })).toBe(false);
    expect(addressDiffers({ ip_address: "10.0.0.9", remote_addr: "10.0.0.5" })).toBe(true);
    expect(addressDiffers({ ip_address: "", remote_addr: "10.0.0.5" })).toBe(false);
  });
  it("formats the time left", () => {
    const now = Date.parse("2026-12-15T12:00:00Z");
    expect(timeLeft("2026-12-15T12:04:05Z", now)).toBe("4:05");
    expect(timeLeft("2026-12-15T12:00:09Z", now)).toBe("0:09");
    expect(timeLeft("2026-12-15T11:59:00Z", now)).toBe("expired");
    expect(timeLeft("not a date", now)).toBe("expired");
  });
});
