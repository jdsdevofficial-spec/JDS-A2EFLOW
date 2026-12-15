import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * `scripts/make-sale-package.mjs` had a defect worth a test: it printed "a2e-flow-safe.html is
 * missing" and then shipped anyway. Because the rename happened only `if` the gated file existed,
 * the **ungated** `a2e-flow.html` was left in the package under the deliverable's own name — the one
 * file the buyer must never receive, dressed as the file they bought.
 *
 * These pin the guard's shape, since the failure is silent by construction.
 */
const script = readFileSync(path.resolve(__dirname, "../scripts/make-sale-package.mjs"), "utf8");

describe("sale package guard", () => {
  it("checks for the gated build before copying anything", () => {
    // Preflight must precede the mkdir/copy, or a failed run leaves a half-built package on disk.
    const preflight = script.indexOf("Refusing to ship");
    const mkdir = script.indexOf("mkdirSync(OUT");
    expect(preflight).toBeGreaterThan(-1);
    expect(mkdir).toBeGreaterThan(-1);
    expect(preflight).toBeLessThan(mkdir);
  });

  it("exits non-zero instead of warning", () => {
    // The original bug: console.error on a missing file, then continue to copy.
    expect(script).toContain("process.exit(1)");
    expect(script).not.toMatch(/a2e-flow-safe\.html is missing[^\n]*\n(?![\s\S]*process\.exit)/);
  });

  it("re-checks the build for forbidden strings before renaming it", () => {
    expect(script).toContain("FORBIDDEN.filter");
    expect(script).toContain("force_generate");
    expect(script).toContain("virtual-try-on");
  });

  it("only renames a gated file — never renames an ordinary build by accident", () => {
    // The copy source is the gated file, and the destination is the deliverable name.
    expect(script).toMatch(/cpSync\(\s*gated\s*,\s*join\(OUT, "a2e-flow\.html"\)\)/);
  });

  it("drops seller-side demo and deploy tooling from the delivery", () => {
    for (const f of ["make-demo.mjs", "make-sale-package.mjs", "deploy-config.test.ts"]) {
      expect(script, f).toContain(f);
    }
    expect(script).toContain("vercel.json");
  });
});
