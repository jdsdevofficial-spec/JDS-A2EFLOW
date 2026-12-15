import { describe, expect, it } from "vitest";
import { exactModelTier, exactModelTierLabel, exactModelName } from "../src/lib/modelName";
import { getDef, MODELS } from "../src/lib/registry";
import { readFileSync } from "node:fs";

/**
 * The Downloads list names the exact model, and only the exact model. It sits in a 9px line next to
 * a date and an expiry countdown; repeating the family ("Nano Banana · Nano Banana Pro") pushed the
 * one useful word off the end of the row.
 */
const panel = readFileSync(__dirname + "/../src/components/DownloadsPanel.tsx", "utf8");
const history = readFileSync(__dirname + "/../src/lib/history.ts", "utf8");

describe("download rows name the exact model only", () => {
  it("uses the tier, not the family-qualified name", () => {
    expect(panel).toContain("exactModelTierLabel(");
    expect(panel).not.toContain("exactModelName(");
  });

  it("falls back to the family name only when there is no tier at all", () => {
    // A single-model family has no tier to show, so the name is the honest fallback there.
    expect(panel).toMatch(/\?\?\s*def\.name/);
  });

  it("does the same for history rows, which share the list", () => {
    expect(history).toContain("exactModelTierLabel(");
    expect(history).not.toContain("exactModelName(");
  });

  it("never renders the family-qualified form in a row", () => {
    // The separator used by exactModelName must not appear in the rendered label path.
    expect(panel).not.toMatch(/nodeName\} · /);
  });

  it("still distinguishes two tiers of the same family", () => {
    // The whole point: these must not read the same.
    const def = getDef("a2e-image")!;
    const v2 = exactModelTier(def, { model_type: "a2e-v2" });
    const v3 = exactModelTier(def, { model_type: "a2e-v3" });
    expect(v2).toBeTruthy();
    expect(v3).toBeTruthy();
    expect(v2).not.toBe(v3);
    // And neither carries the family prefix.
    expect(v3).not.toContain("·");
    expect(v3).not.toContain(def.name);
  });

  it("has a non-empty label for every model in the registry", () => {
    for (const def of MODELS) {
      const label = exactModelTier(def, {}) ?? def.name;
      expect(label.length, def.id).toBeGreaterThan(0);
      expect(label).not.toContain("undefined");
    }
  });

  it("keeps the family-qualified form available where there is room", () => {
    // Node header and inspector still use it — this test is here so a future change doesn't
    // "simplify" those too without deciding to.
    const shell = readFileSync(__dirname + "/../src/components/ModelNode.tsx", "utf8");
    expect(shell).toContain("exactModelName(");
    expect(exactModelName(getDef("nano-banana")!, { model: "nano-banana-pro" })).toContain("·");
  });

  it("keeps clean Cheap.dev model labels without adding legacy credit-rate annotations", () => {
    const def = getDef("a2e-video")!;
    expect(exactModelTier(def, { model_version: "a2e-v2-flash" })).toBe("A2E v2 Flash");
    expect(exactModelTierLabel(def, { model_version: "a2e-v2-flash" })).toBe("A2E v2 Flash");
  });

  it("leaves a label with no rate untouched", () => {
    expect(exactModelTierLabel(getDef("a2e-image")!, { model_type: "a2e-v3" })).toBe("A2E v3");
    expect(exactModelTierLabel(getDef("gpt-image")!, { model: "gpt-image-2" })).toBe("gpt-image-2");
  });

  it("does not strip a label down to nothing", () => {
    // If a label were *only* a rate, the fallback must keep something rather than render blank.
    for (const def of MODELS) {
      const label = exactModelTierLabel(def, {}) ?? def.name;
      expect(label.trim().length, def.id).toBeGreaterThan(0);
    }
  });
});
