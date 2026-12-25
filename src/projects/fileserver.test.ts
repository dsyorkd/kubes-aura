import { describe, expect, it } from "vitest";
import { formProblems, settingsOf, shareAddress, failureHint, type FileServerForm } from "./fileserver";

const ok: FileServerForm = { nodeId: 1, folder: "", share: "files", user: "share", readOnly: false };

describe("file server form", () => {
  it("accepts the defaults and a folder under a mount place", () => {
    expect(formProblems(ok)).toEqual([]);
    expect(formProblems({ ...ok, folder: "/mnt/disk/media" })).toEqual([]);
    expect(formProblems({ ...ok, folder: "/media/pi/My Disk" })).toEqual([]);
  });
  it("refuses system folders, odd paths and reserved names", () => {
    for (const folder of ["/etc", "/", "/mnt", "/var/lib/pi-agent", "/mnt/../etc", "/mnt/a/./b", "/mnt/disk/", "mnt/disk", "/mnt//x", "/mnt/a;b", "/mnt/$HOME"]) {
      expect(formProblems({ ...ok, folder }), folder).not.toEqual([]);
    }
    expect(formProblems({ ...ok, user: "root" })).not.toEqual([]);
    expect(formProblems({ ...ok, user: "Bob" })).not.toEqual([]);
    expect(formProblems({ ...ok, share: "1files" })).not.toEqual([]);
    expect(formProblems({ ...ok, nodeId: 0 })).not.toEqual([]);
  });
  it("always sends the password and leaves out an empty folder", () => {
    expect(settingsOf(ok, "Passw0rdPassw0rd")).toEqual({ password: "Passw0rdPassw0rd", user: "share", share: "files", read_only: "no" });
    expect(settingsOf({ ...ok, folder: "/mnt/d", readOnly: true }, "x".repeat(20), "reuse")).toMatchObject({ folder: "/mnt/d", read_only: "yes", existing_data: "reuse" });
  });
  it("writes the address the way each system wants it", () => {
    expect(shareAddress("10.0.0.5", "files", "mac")).toBe("smb://10.0.0.5/files");
    expect(shareAddress("10.0.0.5", "files", "windows")).toBe("\\\\10.0.0.5\\files");
  });
  it("explains the usual failures", () => {
    expect(failureHint("port is already allocated")).toContain("445");
    expect(failureHint("folder /mnt/x is not there")).toContain("/srv, /mnt or /media");
  });
});
