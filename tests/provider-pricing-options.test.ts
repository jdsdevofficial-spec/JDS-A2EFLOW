import { describe, expect, it } from "vitest";
import { defaultParams, getDef, MODELS } from "../src/lib/registry";
import { providerAwareFields } from "../src/lib/providerPricing";
import { rv } from "../src/lib/registry/helpers";

describe("provider-specific priced options", () => {
  // A2E Video visibility is separate from price eligibility; unpriced requests stay execution-blocked.
  it("keeps registered options visible across gateways even without a live price", () => {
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
      const options = typeof field.options === "function" ? field.options(params) : field.options ?? [];
      return options.map((option) => option.value);
    };

    expect(resolution(providerAwareFields(def, params, "cheapdev", table))).toEqual(["1080P", "2K", "4K"]);
    expect(resolution(providerAwareFields(def, params, "cheapdev", null))).toEqual(["1080P", "2K", "4K"]);
    expect(resolution(providerAwareFields(def, params, "a2e", null))).toEqual(["1080P", "2K", "4K"]);
  });

  it("keeps every registered select option visible for models without an A2E rate", () => {
    for (const id of ["talking-photo", "actorSwap", "upscale", "kling-4.0"]) {
      const def = getDef(id);
      if (!def) throw new Error(`Missing model definition: ${id}`);
      const params = defaultParams(def);
      const fields = providerAwareFields(def, params, "a2e", null);
      for (const source of def.fields.filter((f) => f.type === "select" && (!f.show || f.show(params)))) {
        const expected = (rv(source.options, params) ?? []).map((o) => o.value);
        if (!expected.length) continue;
        const visible = fields.find((f) => f.key === source.key);
        expect(visible, `${id}.${source.key}`).toBeDefined();
        expect((rv(visible!.options, params) ?? []).map((o) => o.value), `${id}.${source.key}`).toEqual(expected);
      }
    }
  });

  it("keeps A2E Video's documented model and generation modes visible without inventing prices", () => {
    const def = getDef("a2e-video")!;
    const values = (key: string, params: ReturnType<typeof defaultParams>) => {
      const field = providerAwareFields(def, params, "a2e", null).find((item) => item.key === key)!;
      return (rv(field.options, params) ?? []).map((option) => option.value);
    };

    const base = defaultParams(def);
    expect(values("model_version", base)).toEqual(["a2e", "a2e-v2", "a2e-v2-flash"]);

    const v2 = { ...base, model_version: "a2e-v2" };
    expect(values("gmode", v2)).toEqual([
      "image-to-video", "text-to-video", "reference-to-video", "first-last-frame", "extend-video",
    ]);

    const flash = { ...base, model_version: "a2e-v2-flash" };
    expect(values("gmode", flash)).toEqual([
      "image-to-video", "text-to-video", "reference-to-video", "first-last-frame", "extend-video",
    ]);

    const v1 = { ...base, model_version: "a2e" };
    expect(values("gmode", v1)).toEqual([
      "image-to-video", "reference-to-video", "first-last-frame", "extend-video",
    ]);
  });

  it("keeps every registered generation-mode selector visible across gateways and models", () => {
    const modeKeys = new Set(["mode", "gmode", "generation_mode", "task_type", "output_type"]);
    for (const def of MODELS) {
      const params = defaultParams(def);
      for (const source of def.fields.filter((field) => modeKeys.has(field.key) && (!field.show || field.show(params)))) {
        const expected = (rv(source.options, params) ?? []).map((option) => option.value);
        if (!expected.length) continue;
        for (const gateway of ["a2e", "cheapdev"] as const) {
          const visible = providerAwareFields(def, params, gateway, null).find((field) => field.key === source.key);
          expect(visible, `${def.id}.${source.key} on ${gateway}`).toBeDefined();
          expect((rv(visible!.options, params) ?? []).map((option) => option.value), `${def.id}.${source.key} on ${gateway}`).toEqual(expected);
        }
      }
    }
  });
});
