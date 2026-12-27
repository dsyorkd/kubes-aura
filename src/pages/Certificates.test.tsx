import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import Certificates from "./Certificates";
import type { CaInfo, CertRequest } from "@/api/types";

function html(ca: CaInfo, requests?: CertRequest[]) {
  const qc = new QueryClient();
  qc.setQueryData(["ca"], ca);
  if (requests) qc.setQueryData(["ca", "requests"], { requests });
  const out = renderToString(<QueryClientProvider client={qc}><Certificates /></QueryClientProvider>);
  return out.split("<!-- -->").join("");
}

describe("Certificates", () => {
  it("offers to create the authority first", () => {
    const out = html({ exists: false });
    expect(out).toContain("Create certificate authority");
    expect(out).not.toContain("Certificate requests");
  });

  it("draws with no certificates issued yet, even when the list arrives as null", () => {
    const qc = new QueryClient();
    qc.setQueryData(["ca"], { exists: true, fingerprint: "AB:CD" });
    qc.setQueryData(["ca", "requests"], { requests: [] });
    qc.setQueryData(["ca", "issued"], { certificates: null, warn_days: 30 });
    const out = renderToString(<QueryClientProvider client={qc}><Certificates /></QueryClientProvider>).split("<!-- -->").join("");
    expect(out).toContain("No certificates yet.");
    expect(out).toContain("Issue a certificate for a service");
  });

  it("shows the fingerprint and pending requests with approve and deny", () => {
    const out = html({ exists: true, fingerprint: "AB:CD" }, [
      { id: "1", label: "pi-03 UI", names: ["pi-03.fleet.home.arpa"], ips: ["192.168.4.12"], usage: "server", state: "pending", created_at: "2026-12-22T07:00:00Z" },
      { id: "2", label: "old", names: ["x.lan"], ips: null, usage: "both", state: "approved", created_at: "2026-12-21T07:00:00Z" },
    ]);
    expect(out).toContain("AB:CD");
    expect(out).toContain("Trust this authority on your devices");
    expect(out).toContain("/api/v1/ca/certificate?format=mobileconfig");
    expect(out).toContain("/api/v1/ca/certificate?format=der");
    expect(out).toContain("/api/v1/ca/certificate?format=chain");
    expect(out).toContain("Trust this authority on your nodes");
    expect(out).toContain('href="/trust"');
    expect(out).toContain("Certificate Trust Settings"); // the iPhone step people miss
    expect(out).toContain("pi-03.fleet.home.arpa, 192.168.4.12");
    expect(out.match(/Approve/g)).toHaveLength(1); // only the pending one
    expect(out).toContain("Deny");
  });
});
