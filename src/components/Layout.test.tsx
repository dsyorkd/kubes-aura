import { describe, expect, it } from "vitest";
import { navFor } from "./Layout";

describe("navFor", () => {
  const labels = (role: string, wide: boolean) => navFor(role, wide).map((n) => n.label);

  it("shows Certificates to admins in the sidebar only", () => {
    expect(labels("admin", true)).toContain("Certificates");
    expect(labels("admin", false)).not.toContain("Certificates");
  });

  it("hides it from people who cannot use it", () => {
    expect(labels("viewer", true)).not.toContain("Certificates");
    expect(labels("operator", true)).not.toContain("Certificates");
  });

  it("puts Updates in the phone bar for admins too, so the page can be reached there", () => {
    expect(labels("admin", false)).toContain("Updates");
    expect(labels("viewer", false)).not.toContain("Updates");
  });

  it("keeps the six main places for everyone", () => {
    expect(labels("viewer", false)).toEqual(["Dashboard", "Projects", "Nodes", "Clusters", "Network", "Observe"]);
  });
});
