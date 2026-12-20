import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { MODEL_SHOWCASES, showcaseForFamily } from "@/lib/modelShowcases";

const root = path.resolve(__dirname, "..");

describe("landing showcase assets", () => {
  it("registers the PixVerse, Kling, and Seedance clips for the crawler and family modal", () => {
    expect(MODEL_SHOWCASES.map(({ family }) => family)).toEqual(["PixVerse", "Kling", "Seedance"]);
    for (const item of MODEL_SHOWCASES) {
      expect(showcaseForFamily(item.family)).toBe(item);
      expect(existsSync(path.join(root, "public", item.file))).toBe(true);
    }
  });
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
