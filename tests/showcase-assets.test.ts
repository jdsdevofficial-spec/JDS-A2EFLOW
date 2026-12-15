import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "..");

describe("landing showcase image assets", () => {
  it("ships every sample image referenced by the moving background and landing visuals", () => {
    const sources = ["src/components/Landing/Showcase3D.tsx", "src/app/page.tsx"];
    const referenced = new Set<string>();
    for (const source of sources) {
      const contents = readFileSync(path.join(root, source), "utf8");
      for (const [, name] of contents.matchAll(/\/showcase\/(sample-[\w-]+\.jpg)/g)) referenced.add(name);
    }

    expect(referenced.size).toBeGreaterThan(0);
    for (const name of referenced) {
      const asset = path.join(root, "public/showcase", name);
      expect(existsSync(asset), `${name} should exist in public/showcase`).toBe(true);
      expect(statSync(asset).size).toBeGreaterThan(0);
    }
  });
});
