// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { EditTracker } from "./edits";

function field(html: string) {
  document.body.innerHTML = html;
  return document.body.firstElementChild!.querySelector("input,textarea,select") as HTMLInputElement;
}
/** What a person does: focus the field, then change what it holds. */
function type(t: EditTracker, el: HTMLInputElement, value: string) {
  t.focus(el);
  el.value = value;
  t.edit(el);
}

describe("EditTracker", () => {
  it("counts typing as unsaved until the field is back to what it held", () => {
    const t = new EditTracker();
    const el = field('<div><input value="8.8.8.8"></div>');
    expect(t.dirty()).toBe(false);
    type(t, el, "1.1.1.1");
    expect(t.dirty()).toBe(true);
    type(t, el, "8.8.8.8"); // typed it back
    expect(t.dirty()).toBe(false);
  });

  it("does not count a field the page emptied or refilled itself after a save", () => {
    const t = new EditTracker();
    const el = field("<div><input></div>");
    type(t, el, "browser-test.invalid");
    expect(t.dirty()).toBe(true);
    el.value = ""; // the form reset itself after Apply
    expect(t.dirty()).toBe(false);
    type(t, el, "again");
    el.value = "what the controller sent back"; // the page refilled it
    expect(t.dirty()).toBe(false);
  });

  it("stops asking once a write was saved", () => {
    const t = new EditTracker();
    const el = field("<div><textarea></textarea></div>");
    type(t, el, "a line");
    t.clear();
    expect(t.dirty()).toBe(false);
    type(t, el, "another line"); // editing again starts over
    expect(t.dirty()).toBe(true);
  });

  it("ignores filters and searches, and fields that are no longer on the page", () => {
    const t = new EditTracker();
    const el = field('<div><div data-unguarded><input></div></div>');
    type(t, el, "ssh");
    expect(t.dirty()).toBe(false);
    const gone = field("<div><input></div>");
    type(t, gone, "typed");
    expect(t.dirty()).toBe(true);
    gone.remove();
    expect(t.dirty()).toBe(false);
  });

  it("handles a checkbox and a select, even when focus was not given first", () => {
    const t = new EditTracker();
    const box = field('<div><input type="checkbox"></div>');
    box.checked = true;
    t.edit(box); // no focus event, as in Safari
    expect(t.dirty()).toBe(true);
    box.checked = false;
    t.edit(box);
    expect(t.dirty()).toBe(false);

    const t2 = new EditTracker();
    document.body.innerHTML = '<div><select><option value="a">a</option><option value="b">b</option></select></div>';
    const sel = document.querySelector("select")!;
    t2.focus(sel);
    sel.value = "b";
    t2.edit(sel);
    expect(t2.dirty()).toBe(true);
  });
});
