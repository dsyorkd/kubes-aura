import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ProxmoxCard, { spaced } from "./ProxmoxCard";

const render = (props: { error?: string } = {}) => renderToString(<QueryClientProvider client={new QueryClient()}><ProxmoxCard {...props} /></QueryClientProvider>);

describe("ProxmoxCard", () => {
  it("renders an empty form with a password field for the secret and the least-rights steps", () => {
    const html = render();
    expect(html).toContain("Proxmox address");
    expect(html).toContain("Token ID");
    expect(html).toContain('type="password"');
    expect(html).toContain("Check certificate");
    expect(html).toContain("PVEAuditor");
    expect(html).toContain("Connect");
  });
  it("shows a map error", () => {
    expect(render({ error: "Proxmox rejected the API token" })).toContain("Proxmox rejected the API token");
  });
  it("shows no certificate as trusted until the person has looked at it", () => {
    const html = render();
    expect(html).not.toContain("will be trusted");
    expect(html).not.toContain("trust this certificate");
  });
  it("lays a fingerprint out in pairs, the way Proxmox shows it", () => {
    expect(spaced("abcdef0123")).toBe("AB:CD:EF:01:23");
  });
});
