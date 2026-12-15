import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * The demo/sale packaging path (`scripts/make-demo.mjs`, `make-sale-package.mjs`)
 * belonged to an older asset-sale packaging flow. Those scripts are no longer
 * wired into `package.json`.
 *
 * The separate likeness safety gate remains intentional: the four likeness
 * models must still be removable from the shipped bundle.
 */
const root = path.resolve(__dirname, "..");
const loader = readFileSync(path.join(root, "scripts/safe-gate-loader.cjs"), "utf8");

describe("gated build integrity", () => {
  it("targets all four likeness models", () => {
    for (const id of ["faceSwap", "headSwap", "actorSwap", "tryOn"]) {
      expect(loader).toContain(id);
    }
  });

  it("also strips the filter-disabling parameter", () => {
    expect(loader).toContain("force_generate");
  });


  it("is scoped to exactly two registry files", () => {
    // A loader that ran everywhere could corrupt unrelated modules.
    const matches = loader.match(/src\/lib\/[a-z/-]+\.ts/g) ?? [];
    expect(new Set(matches).size).toBe(2);
  });
});
