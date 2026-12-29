import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FileView, FolderView, crumbs, fileNotice, joinPath, kindText, modeText, parentPath } from "./Files";

const noop = () => {};

describe("files", () => {
  it("moves between folders by path", () => {
    expect(parentPath("/etc/ssh")).toBe("/etc");
    expect(parentPath("/etc")).toBe("/");
    expect(parentPath("/")).toBe("/");
    expect(joinPath("/", "etc")).toBe("/etc");
    expect(joinPath("/etc", "hosts")).toBe("/etc/hosts");
    expect(crumbs("/etc/ssh")).toEqual([{ name: "/", path: "/" }, { name: "etc", path: "/etc" }, { name: "ssh", path: "/etc/ssh" }]);
    expect(crumbs("/")).toHaveLength(1);
  });
  it("shows permissions as four octal digits and names the kinds", () => {
    expect(modeText(0o644)).toBe("0644");
    expect(modeText(0o600)).toBe("0600");
    expect(modeText(undefined)).toBe("0000");
    expect(kindText("dir")).toBe("folder");
    expect(kindText("weird")).toBe("special");
  });
  it("lists folders and files, shows a link's target, and does not offer a hidden file", () => {
    const h = renderToString(<FolderView path="/etc" onOpen={noop} data={{ entries: [
      { name: "ssh", kind: "dir", mode: 0o755, owner: "root", group: "root" },
      { name: "hostname", kind: "file", size: 6, mode: 0o644, owner: "root", group: "root" },
      { name: "localtime", kind: "link", link_target: "/usr/share/zoneinfo/UTC" },
      { name: "shadow", kind: "file", hidden: true },
    ] }} />);
    expect(h).toContain("ssh/");
    expect(h).toContain("hostname");
    expect(h).toContain("→ /usr/share/zoneinfo/UTC");
    expect(h).toContain("hidden: holds secrets");
    expect(h).toContain("<span class=\"text-slate-400\">shadow</span>");
    expect(h).not.toContain(">shadow</button>");
  });
  it("says when a folder is empty, refused or cut short", () => {
    expect(renderToString(<FolderView path="/x" onOpen={noop} data={{ entries: [] }} />)).toContain("empty");
    expect(renderToString(<FolderView path="/x" onOpen={noop} data={{ refused: "this location holds secrets" }} />)).toContain("holds secrets");
    expect(renderToString(<FolderView path="/x" onOpen={noop} data={{ entries: [{ name: "a", kind: "file" }], truncated: true }} />)).toContain("Only the first 1 entries");
  });
  it("shows a file's text, its owner and a short digest, and warns about a file that can stop the node", () => {
    const h = renderToString(<FileView onOpenTarget={noop} data={{ path: "/etc/fstab", kind: "file", size: 120, mode: 0o644, owner: "root", group: "root", content: "# fstab\n", sha256: "a".repeat(64), critical: true }} />);
    expect(h).toContain("/etc/fstab");
    expect(h).toContain("# fstab");
    expect(h).toContain("0644");
    expect(h).toContain("sha256 aaaaaaaaaaaa");
    expect(h).toContain("stop the node from starting");
  });
  it("shows HTML in a file's text as text, never as markup", () => {
    const text = '<script>alert(1)</script><img src=x onerror=alert(2)>';
    const h = renderToString(<FileView onOpenTarget={noop} data={{ path: "/srv/page.html", kind: "file", size: text.length, mode: 0o644, owner: "pi", group: "pi", content: text, sha256: "b".repeat(64) }} />);
    expect(h).not.toContain("<script>");
    expect(h).not.toContain("<img");
    expect(h).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });
  it("shows why a file is not shown, and no text", () => {
    const f = { path: "/etc/shadow", kind: "file", unreadable: "hidden: this file holds secrets" };
    expect(fileNotice(f)).toContain("hidden");
    const h = renderToString(<FileView onOpenTarget={noop} data={f} />);
    expect(h).toContain("holds secrets");
    expect(h).not.toContain("<pre");
    expect(renderToString(<FileView onOpenTarget={noop} data={{ path: "/etc/localtime", kind: "link", link_target: "/usr/share/zoneinfo/UTC", unreadable: "this is a link; open the file it points to" }} />)).toContain("Open /usr/share/zoneinfo/UTC");
  });
});
