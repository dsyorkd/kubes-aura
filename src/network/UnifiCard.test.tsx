import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import UnifiCard from "./UnifiCard";

describe("UnifiCard", () => {
  it("renders an empty form with no key field value, and shows a map error", () => {
    const qc = new QueryClient();
    const html = renderToString(<QueryClientProvider client={qc}><UnifiCard error="UniFi rejected the API key" /></QueryClientProvider>);
    expect(html).toContain("Console address");
    expect(html).toContain('type="password"');
    expect(html).toContain("UniFi rejected the API key");
    expect(html).toContain("Connect");
  });
});
