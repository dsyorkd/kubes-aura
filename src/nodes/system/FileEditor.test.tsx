import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChangedNotice, DiffView, FileEditor, changedUnderneath, nextBase, diffRows, linesOf, saveRequest, withContext } from "./FileEditor";
import { FileView } from "./Files";

const noop = () => {};

describe("file editor", () => {
  it("splits a text into lines without a phantom last line", () => {
    expect(linesOf("")).toEqual([]);
    expect(linesOf("a\nb\n")).toEqual(["a", "b"]);
    expect(linesOf("a\nb")).toEqual(["a", "b"]);
    expect(linesOf("a\n\n")).toEqual(["a", ""]);
  });
  it("diffs two texts line by line", () => {
    expect(diffRows("a\nb\nc\n", "a\nB\nc\n")).toEqual([{ op: " ", text: "a" }, { op: "-", text: "b" }, { op: "+", text: "B" }, { op: " ", text: "c" }]);
    expect(diffRows("", "x\n")).toEqual([{ op: "+", text: "x" }]);
    expect(diffRows("x\n", "")).toEqual([{ op: "-", text: "x" }]);
    expect(diffRows("a\n", "a\n")?.every((r) => r.op === " ")).toBe(true);
  });
  it("gives up on a text too long to compare", () => {
    const big = `${"line\n".repeat(2001)}`;
    expect(diffRows(big, "x\n")).toBeNull();
    expect(renderToString(<DiffView before={big} after="x\n" />)).toContain("too long to compare");
  });
  it("keeps two lines around a change and folds the rest", () => {
    const before = Array.from({ length: 20 }, (_, i) => `l${i}`).join("\n") + "\n";
    const after = before.replace("l10\n", "changed\n");
    const rows = withContext(diffRows(before, after)!, 2);
    expect(rows.filter((r) => "gap" in r)).toHaveLength(2);
    const h = renderToString(<DiffView before={before} after={after} />);
    expect(h).toContain("- l10");
    expect(h).toContain("+ changed");
    expect(h).toContain("unchanged lines");
    expect(h).not.toContain("l0<");
  });
  it("shows HTML in the compared text as text, never as markup", () => {
    const h = renderToString(<DiffView before={"<b>old</b>\n"} after={"<script>alert(1)</script>\n"} />);
    expect(h).not.toContain("<script>");
    expect(h).not.toContain("<b>old");
    expect(h).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });
  it("says when nothing changed", () => {
    expect(renderToString(<DiffView before="a\n" after="a\n" />)).toContain("No line changes");
  });
  it("sends the checksum of the opened text with the new text", () => {
    expect(saveRequest({ path: "/etc/motd", sha256: "abc" }, "new\n", true)).toEqual({ kind: "file", file_action: "write", file_path: "/etc/motd", file_content: "new\n", file_base_sha256: "abc", ack_risk: true });
    expect(saveRequest({ path: "/etc/new" }, "x", false).file_base_sha256).toBe("");
  });
  it("offers Edit only for a file the node says can be edited, and says why not otherwise", () => {
    const ok = renderToString(<FileView nodeId={1} onOpenTarget={noop} data={{ path: "/etc/motd", kind: "file", content: "hi\n", sha256: "abc", can_edit: true }} />);
    expect(ok).toContain("Edit this file");
    const no = renderToString(<FileView nodeId={1} onOpenTarget={noop} data={{ path: "/etc/x", kind: "file", content: "hi\n", sha256: "abc", can_edit: false, edit_refusal: "this is a link; edit the file it points to" }} />);
    expect(no).not.toContain("Edit this file");
    expect(no).toContain("Not edited here: this is a link; edit the file it points to");
    expect(renderToString(<FileView onOpenTarget={noop} data={{ path: "/etc/motd", kind: "file", content: "hi\n", can_edit: true }} />)).not.toContain("Edit this file");
  });
  it("starts with the file's text and nothing to save", () => {
    const h = renderToString(<QueryClientProvider client={new QueryClient()}><FileEditor nodeId={1} file={{ path: "/etc/motd", content: "hi\n", sha256: "abc", can_edit: true }} /></QueryClientProvider>);
    expect(h).toContain("Edit /etc/motd");
    expect(h).toContain(">hi\n</textarea>");
    expect(h).toContain("disabled");
  });
  it("notices a file changed by someone else, but not the person's own save", () => {
    const base = { path: "/srv/a", content: "one\n", sha256: "a".repeat(64) };
    const theirs = { path: "/srv/a", content: "two\n", sha256: "b".repeat(64) };
    expect(changedUnderneath(base, base, "mine\n", false)).toBe(false);
    expect(changedUnderneath(base, theirs, "mine\n", false)).toBe(true);
    // after a good save the file holds the person's text: not a conflict, so the "kept" message stays
    expect(changedUnderneath(base, { ...theirs, content: "mine\n" }, "mine\n", false)).toBe(false);
    expect(changedUnderneath(base, theirs, "mine\n", true)).toBe(false);
    expect(changedUnderneath({ path: "/srv/new" }, theirs, "mine\n", false)).toBe(false);
  });
  it("says the file changed, keeps the text, and offers the new version", () => {
    const h = renderToString(<ChangedNotice onReopen={() => undefined} />);
    expect(h).toContain("changed on the node after you opened it");
    expect(h).toContain("Your text is kept");
    expect(h).toContain("Open the new version");
  });
  it("moves the starting point to the saved text, so a second save needs no reopening", () => {
    const base = { path: "/srv/a", content: "one\n", sha256: "a".repeat(64) };
    const saved = { path: "/srv/a", content: "mine\n", sha256: "c".repeat(64) };
    const theirs = { path: "/srv/a", content: "two\n", sha256: "b".repeat(64) };
    expect(nextBase(base, saved, "mine\n", true)).toBe(saved);
    // before the save is applied, or when the file is not the saved text, the starting point stays
    expect(nextBase(base, saved, "mine\n", false)).toBe(base);
    expect(nextBase(base, theirs, "mine\n", true)).toBe(base);
    expect(nextBase(base, base, "mine\n", true)).toBe(base);
    // a second save then compares against the saved copy: someone else's change after it is still noticed
    expect(changedUnderneath(saved, theirs, "again\n", false)).toBe(true);
    expect(changedUnderneath(saved, saved, "again\n", false)).toBe(false);
  });
});
