import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * Deployment guards.
 *
 * The old version of this file pinned the Vite single-file demo model (a
 * two-file `demo/` folder on Vercel). That model is gone: the app is now a
 * Next.js deployment with server-side auth and a paywall.
 *
 * What must NOT be lost in that change is the reason the file existed — the
 * gated build has to remain reachable, and the public surface must stay
 * unindexable. These assertions guard that.
 */
const root = path.resolve(__dirname, "..");
const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
const nextCfg = readFileSync(path.join(root, "next.config.ts"), "utf8");

describe("deployment config", () => {
  it("keeps a gated build script that actually sets the flag", () => {
    expect(pkg.scripts["build:safe"]).toContain("NEXT_PUBLIC_SAFE_GATE=1");
    // Guard the guard: the ordinary build must not be gated.
    expect(pkg.scripts.build).not.toContain("NEXT_PUBLIC_SAFE_GATE=1");
  });

  it("wires the safe-gate loader into the build", () => {
    expect(nextCfg).toContain("safe-gate-loader.cjs");
    // The loader must be a no-op unless the flag is set.
    const loader = readFileSync(path.join(root, "scripts/safe-gate-loader.cjs"), "utf8");
    expect(loader).toContain('process.env.NEXT_PUBLIC_SAFE_GATE !== "1"');
    expect(loader).toContain("return source");
  });

  it("never rewrites files on disk", () => {
    // The gate is a loader: it transforms text on the way into the bundle. A
    // script that edits the working tree can leave it stripped after a failed
    // build, and the next ordinary build then ships stripped code.
    const loader = readFileSync(path.join(root, "scripts/safe-gate-loader.cjs"), "utf8");
    expect(loader).not.toContain("writeFileSync");
    expect(loader).not.toContain("writeFile");
  });

  it("is not indexable", () => {
    expect(nextCfg).toContain("X-Robots-Tag");
    expect(nextCfg).toContain("noindex");
  });
});
