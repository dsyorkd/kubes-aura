import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { LocaleResponse } from "@/api/hooks";
import { LocaleView, keymapRequest, localeRequest, setting } from "./Locale";

const data: LocaleResponse = { known: true, can_change: true, can_change_keymap: true, lang: "en_GB.UTF-8", keymap: "uk", x11_layout: "gb", locales: ["C.utf8", "en_GB.utf8"], keymaps: ["de", "uk"] };
const html = (d: LocaleResponse) => renderToString(<QueryClientProvider client={new QueryClient()}><LocaleView nodeId={1} data={d} /></QueryClientProvider>);

describe("language and keyboard", () => {
  it("builds requests only for a chosen name", () => {
    expect(localeRequest(" en_GB.utf8 ")).toEqual({ kind: "locale", locale_action: "set_locale", locale_name: "en_GB.utf8" });
    expect(keymapRequest("de")).toEqual({ kind: "locale", locale_action: "set_keymap", locale_name: "de" });
    expect(localeRequest("  ")).toBeNull();
    expect(keymapRequest("")).toBeNull();
    expect(setting(undefined)).toBe("not set");
    expect(setting("uk")).toBe("uk");
  });
  it("shows what is set and offers both changes when the node can do both", () => {
    const h = html(data);
    expect(h).toContain("en_GB.UTF-8");
    expect(h).toContain("shown only");
    expect(h).toContain("Change the language");
    expect(h).toContain("Change the console keyboard");
    expect(h).toContain("en_GB.utf8");
  });
  it("offers only the language on a node whose localectl cannot set the keyboard", () => {
    const h = html({ ...data, can_change_keymap: false, warnings: ["this node's localectl cannot set the keyboard layout"] });
    expect(h).toContain("Change the language");
    expect(h).not.toContain("Change the console keyboard");
    expect(h).toContain("cannot set the keyboard layout");
  });
  it("shows no change controls when the node could not be read", () => {
    const h = html({ known: false, can_change: false, warnings: ["localectl is not available here"] });
    expect(h).toContain("could not be read");
    expect(h).not.toContain("Change the language");
  });
  it("treats flags the node left out as false, so a node without localectl shows no empty lists", () => {
    const h = html({ warnings: ["localectl is not available here"] });
    expect(h).toContain("could not be read");
    expect(h).not.toContain("not set");
    expect(h).not.toContain("Change the language");
    const noChange = html({ known: true, lang: "C.UTF-8" });
    expect(noChange).not.toContain("Change the language");
  });
});
