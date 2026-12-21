import { describe, expect, it } from "vitest";
import { defaultParams, getDef } from "../src/lib/registry";
import { providerAwareFields } from "../src/lib/providerPricing";

describe("provider-specific priced options", () => {
  it("shows A2E Image V3 4K only for Cheap.dev when its live price exists", () => {
    const def = getDef("a2e-image")!;
    const params = { ...defaultParams(def), model_type: "a2e-v3", resolution: "1080P" };
    const table = {
      usdPrices: {
        text2image_a2e_v3_1080p: 0.1,
        text2image_a2e_v3_2k: 0.25,
        text2image_a2e_v3_4k: 0.4,
      },
      units: {
        text2image_a2e_v3_1080p: "per_use",
        text2image_a2e_v3_2k: "per_use",
        text2image_a2e_v3_4k: "per_use",
      },
      multipliers: {},
      fetchedAt: Date.now(),
    };
    const resolution = (fields: ReturnType<typeof providerAwareFields>) => {
      const field = fields.find((item) => item.key === "resolution")!;
      return typeof field.options === "function" ? field.options(params).map((option) => option.value) : [];
    };
    expect(resolution(providerAwareFields(def, params, "cheapdev", table))).toEqual(["1080P", "2K", "4K"]);
    expect(resolution(providerAwareFields(def, params, "a2e", null))).toEqual(["1080P", "2K"]);
  });

  it("fails closed while Cheap.dev's live catalog is unavailable", () => {
    const def = getDef("a2e-image")!;
    const params = { ...defaultParams(def), model_type: "a2e-v3" };
    const fields = providerAwareFields(def, params, "cheapdev", null);
    const resolution = fields.find((item) => item.key === "resolution")!;
    expect(typeof resolution.options === "function" ? resolution.options(params) : []).toEqual([]);
  });

  it("hides A2E variants without an exact published credit estimate", () => {
    for (const id of ["talking-photo", "actorSwap", "upscale"]) {
      const def = getDef(id);
      if (!def) throw new Error(`Missing model definition: ${id}`);
      const params = defaultParams(def);
      const fields = providerAwareFields(def, params, "a2e", null);
      for (const field of fields) {
        if (field.type !== "select" || typeof field.options !== "function") continue;
        expect(field.options(params), `${id}.${field.key}`).toEqual([]);
      }
    }
  });
});
