import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ReplaceAuthority, type Replacement } from "./ReplaceAuthority";

function html(r: Replacement | null, issued: unknown = { certificates: null, warn_days: 30 }) {
  const qc = new QueryClient();
  qc.setQueryData(["ca", "replacement"], r);
  qc.setQueryData(["ca", "issued"], issued);
  return renderToString(<QueryClientProvider client={qc}><ReplaceAuthority /></QueryClientProvider>).split("<!-- -->").join("");
}

const base: Replacement = { mode: "planned", phase: "prepared", started_at: "2026-12-27T07:00:00Z", old_fingerprint: "OLD:FP", new_fingerprint: "NEW:FP" };

describe("ReplaceAuthority", () => {
  it("offers a planned replacement and, behind a second click, a stolen-key one", () => {
    const out = html(null);
    expect(out).toContain("Start a planned replacement");
    expect(out).toContain("The key was stolen");
  });

  it("before the switch shows the new fingerprint, the downloads and no worksheet or removal", () => {
    const out = html(base);
    expect(out).toContain("NEW:FP");
    expect(out).toContain("/api/v1/ca/certificate?which=next&amp;format=mobileconfig");
    expect(out).toContain("Switch to the new authority");
    expect(out).toContain("Cancel the replacement");
    expect(out).not.toContain("Remove the old authority");
    expect(out).not.toContain("Move each service");
  });

  it("after the switch shows a tick box per service and the removal that needs the old fingerprint", () => {
    const out = html({ ...base, phase: "switched" }, { certificates: [
      { id: "a", label: "Grafana", serial: "1", not_after: "2027-12-27T00:00:00Z", days_left: 300 },
      { id: "b", label: "Proxmox", serial: "2", not_after: "2027-12-27T00:00:00Z", days_left: 300 },
    ], warn_days: 30 });
    expect(out).toContain("Grafana");
    expect(out).toContain("Proxmox");
    expect(out.match(/type="checkbox"/g)).toHaveLength(2);
    expect(out).toContain("OLD:FP");
    expect(out).toContain("Remove the old authority");
    expect(out).toContain("Go back to the old authority");
    expect(out).not.toContain("Cancel the replacement");
  });

  it("after a theft there is no way back, and the tokens that were cancelled are shown", () => {
    const out = html({ ...base, mode: "stolen", phase: "switched", tokens_removed: 3 }, { certificates: [], warn_days: 30 });
    expect(out).toContain("after a theft");
    expect(out).not.toContain("Go back to the old authority");
    expect(out).toContain("3 unused join tokens cancelled");
    expect(out).toContain("No service certificates were issued from here.");
  });

  it("draws when the list of issued certificates is null", () => {
    expect(() => html({ ...base, phase: "switched" })).not.toThrow();
  });
});
