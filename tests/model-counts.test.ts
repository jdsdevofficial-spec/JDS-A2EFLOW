import { describe, expect, it } from "vitest";
import { getDef, modelCounts, variantCount } from "../src/lib/registry";

/**
 * The landing counts models the way the catalog does: every variant a node's
 * Model / Version / Tier selector can pick is a model of its own. The owner's
 * own examples are the spec — these tests are that spec, verbatim.
 */
describe("variants count as models", () => {
  it("A2E v1, v2, v2 Flash counts as 3", () => {
    expect(variantCount(getDef("a2e-video")!)).toBe(3);
  });

  it("Seedance 2.0 standard, fast, mini counts as 3", () => {
    expect(variantCount(getDef("seedance-2.0")!)).toBe(3);
  });

  it("counts the newly documented Nano Banana 3 variants", () => {
    expect(variantCount(getDef("nano-banana")!)).toBe(7);
  });

  it("a single-model node counts as 1", () => {
    expect(variantCount(getDef("seedance-2.5")!)).toBe(1);
    expect(variantCount(getDef("wan-2.5")!)).toBe(1);
    expect(variantCount(getDef("seedance-1.5")!)).toBe(1);
    expect(variantCount(getDef("pixverse-v7")!)).toBe(1);
  });

  it("modes and quality are not models", () => {
    // Wan 2.7's 6 task modes and Kling Omni's quality tiers are parameters of
    // one model each — they must not inflate the count.
    expect(variantCount(getDef("wan-2.7")!)).toBe(1);
    expect(variantCount(getDef("kling-omni")!)).toBe(1);
  });

  it("counts add up and video is well past the old 20", () => {
    const c = modelCounts();
    expect(c.total).toBe(c.video + c.image + c.audio + c.tool);
    expect(c.video).toBeGreaterThan(20);
    expect(c.image).toBeGreaterThan(0);
    expect(c.audio).toBeGreaterThan(0);
  });
});
