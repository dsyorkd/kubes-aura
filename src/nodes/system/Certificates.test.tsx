import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CertificatesResponse } from "@/api/hooks";
import { CertificatesView, addCertRequest, anchorState, groupedPrint, removeCertRequest } from "./Certificates";

const data: CertificatesResponse = {
  known: true, can_change: true, tool: "update-ca-certificates", anchor_dir: "/usr/local/share/ca-certificates", bundle_count: 146,
  anchors: [
    { file: "pictl-0123456789abcdef.crt", subject: "CN=Home CA", fingerprint: "ab".repeat(32), not_after: "2030-01-02T00:00:00Z", is_ca: true, ours: true },
    { file: "other.crt", subject: "CN=Work CA", fingerprint: "cd".repeat(32), is_ca: true },
    { file: "junk.crt", problem: "not a readable certificate" },
  ],
};
const html = (d: CertificatesResponse) => renderToString(<QueryClientProvider client={new QueryClient()}><CertificatesView nodeId={1} data={d} /></QueryClientProvider>);

describe("trusted certificate authorities", () => {
  it("builds a request only from something pasted, and carries the tick", () => {
    expect(addCertRequest("   ", true)).toBeNull();
    expect(addCertRequest(" PEM ", true)).toEqual({ kind: "certificate", cert_action: "add", cert_pem: "PEM", ack_risk: true });
    expect(addCertRequest("PEM", false)?.ack_risk).toBeUndefined();
    expect(removeCertRequest("")).toBeNull();
    expect(removeCertRequest(" ab ")).toEqual({ kind: "certificate", cert_action: "remove", cert_fingerprint: "ab" });
  });
  it("groups a fingerprint and words an entry's state, missing flags being false", () => {
    expect(groupedPrint("abcdef")).toBe("AB:CD:EF");
    expect(groupedPrint(undefined)).toBe("");
    expect(anchorState({ is_ca: true })).toBe("in date");
    expect(anchorState({})).toBe("not marked as an authority");
    expect(anchorState({ expired: true, is_ca: true })).toBe("expired");
    expect(anchorState({ problem: "a link, not read" })).toBe("a link, not read");
  });
  it("lists the entries, offers removal only for ours, and shows the fingerprint to check", () => {
    const h = html(data);
    expect(h).toContain("Home CA");
    expect(h).toContain("146 authorities");
    expect(h).toContain("added by someone else");
    expect(h).toContain("not a readable certificate");
    expect(h).toContain(groupedPrint("ab".repeat(32)));
    expect((h.match(/Stop trusting/g) ?? []).length).toBe(1);
    expect(h).toContain("Trust a certificate authority");
  });
  it("shows no controls when the node cannot change them, or says it could not read them", () => {
    const ro = html({ ...data, can_change: undefined });
    expect(ro).not.toContain("Stop trusting");
    expect(ro).not.toContain("Trust a certificate authority");
    expect(html({})).toContain("could not be read");
  });
  it("renders hostile subjects as plain text", () => {
    const h = html({ known: true, anchors: [{ file: "x.crt", subject: "<img src=x onerror=alert(1)>" }] });
    expect(h).not.toContain("<img");
    expect(h).toContain("&lt;img");
  });
});
