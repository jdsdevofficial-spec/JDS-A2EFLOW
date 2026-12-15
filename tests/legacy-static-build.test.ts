import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "..");

describe("retired standalone HTML outputs", () => {
  it("does not keep generated pre-Cheap.dev bundles in the source tree", () => {
    expect(existsSync(path.join(root, "a2e-flow.html"))).toBe(false);
    expect(existsSync(path.join(root, "a2e-flow-safe.html"))).toBe(false);
  });

  it("refuses to package or deploy a stale bundle that targets api.a2e.ai", () => {
    for (const file of ["scripts/make-demo.mjs", "scripts/make-sale-package.mjs", "scripts/bundle-html.mjs"]) {
      const source = readFileSync(path.join(root, file), "utf8");
      expect(source).toContain("https://api.a2e.ai");
      expect(source).toMatch(/Refusing to (?:deploy|ship|publish)/i);
    }
  });
});
