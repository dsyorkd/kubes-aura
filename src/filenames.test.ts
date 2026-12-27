import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Two files whose names differ only by case collide on a Mac or Windows disk (and
// "./buildjobs" then resolves to the wrong one), so the UI would not build there.
// The last extension is ignored, because BuildJobs.tsx and buildjobs.ts clash even
// though the extensions differ. List every such pair under the source and test dirs.
function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  );
}

describe("file names", () => {
  it("no two files differ only by case", () => {
    const seen = new Map<string, string>();
    const clashes: string[] = [];
    for (const dir of ["src", "test"]) {
      let files: string[] = [];
      try {
        files = walk(dir);
      } catch {
        continue;
      }
      for (const f of files) {
        const key = f.toLowerCase().replace(/\.[^./]+$/, "");
        const other = seen.get(key);
        if (other !== undefined) clashes.push(`${other} and ${f}`);
        else seen.set(key, f);
      }
    }
    expect(clashes).toEqual([]);
  });
});
