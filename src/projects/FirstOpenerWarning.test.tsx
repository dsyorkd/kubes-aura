import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import { FirstOpenerWarning } from "./FirstOpenerWarning";

it("says the first person to open a new WordPress site becomes its administrator", () => {
  const out = renderToString(<FirstOpenerWarning />);
  expect(out).toMatch(/first can finish it and become the site(&#x27;|')s administrator/);
});
