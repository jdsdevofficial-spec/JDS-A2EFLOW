import { describe, expect, it } from "vitest";
import { defaultParams, getDef, normalizeParams } from "../src/lib/registry";
import { rv } from "../src/lib/registry/helpers";

const ctx = {
  prompt: "",
  title: "",
  preview: false,
  typeOf: () => "image" as const,
  duration: async () => 0,
  imageSize: async () => ({ w: 1024, h: 1024 }),
};

const optionsFor = (id: string, key: string, params: Record<string, unknown>) => {
  const def = getDef(id)!;
  const field = def.fields.find((f) => f.key === key)!;
  expect(field, `${id} field ${key}`).toBeTruthy();
  return rv(field.options, { ...defaultParams(def), ...params })!.map((o) => o.value);
};

describe("image resolution options match the published Cheap.dev catalog rows", () => {
  it("locks GPT Image 2.6 Economy to its single 1K row while the other tiers keep 1K / 2K / 4K", () => {
    expect(optionsFor("gpt-image", "resolution", { model: "gpt-image-2.6-economy" })).toEqual(["1K"]);
    expect(optionsFor("gpt-image", "resolution", { model: "gpt-image-2.6-sunburst" })).toEqual(["1K", "2K", "4K"]);
    expect(optionsFor("gpt-image", "resolution", { model: "gpt-image-2.5-flare" })).toEqual(["1K", "2K", "4K"]);
    // A stored 2K folds back to the first published option when the model switches to Economy.
    const gpt = getDef("gpt-image")!;
    expect(normalizeParams(gpt, { ...defaultParams(gpt), model: "gpt-image-2.6-economy", resolution: "2K" }).resolution).toBe("1K");
  });

  it("sells Flux 2 Pro at 1K / 2K only while Flux 3 Klein keeps the API's full ladder", () => {
    expect(optionsFor("flux", "resolution", { model: "flux-2-pro" })).toEqual(["1K", "2K"]);
    expect(optionsFor("flux", "resolution", { model: "flux-3-klein" })).toEqual(["1K", "2K", "4K"]);
    const flux = getDef("flux")!;
    expect(normalizeParams(flux, { ...defaultParams(flux), model: "flux-2-pro", resolution: "4K" }).resolution).toBe("1K");
  });

  it("limits Seedream 5.0 Pro to its 1K / 2K rows and keeps 5.5 at 1K / 1.5K / 2K", () => {
    expect(optionsFor("seedream", "resolution", { model_version: "5.0-pro" })).toEqual(["1K", "2K"]);
    expect(optionsFor("seedream", "resolution", { model_version: "5.5" })).toEqual(["1K", "1.5K", "2K"]);
    expect(optionsFor("seedream", "resolution", { model_version: "4.5" })).toEqual(["auto", "1K", "2K", "3K", "4K"]);
    expect(optionsFor("seedream", "resolution", { model_version: "5.0" })).toEqual(["auto", "1K", "2K", "3K", "4K"]);
    const seedream = getDef("seedream")!;
    expect(normalizeParams(seedream, { ...defaultParams(seedream), model_version: "5.0-pro", resolution: "4K" }).resolution).toBe("1K");
  });

  it("exposes Qwen as aspect + resolution instead of raw pixel sizes and builds the API size from them", async () => {
    const qwen = getDef("qwen-image")!;
    expect(qwen.fields.some((f) => f.key === "size")).toBe(false);

    expect(optionsFor("qwen-image", "resolution", { model: "qwen-image-3.0-pro" })).toEqual(["1K", "2K"]);
    expect(optionsFor("qwen-image", "resolution", { model: "qwen-image-3.0" })).toEqual(["1K"]);
    expect(optionsFor("qwen-image", "resolution", { model: "qwen-image-2.0-pro" })).toEqual(["1K"]);

    // 2K has no 21:9 size in the API's ladder; 1K keeps every ratio.
    expect(optionsFor("qwen-image", "aspect_ratio", { resolution: "2K" })).not.toContain("21:9");
    expect(optionsFor("qwen-image", "aspect_ratio", { resolution: "1K" })).toContain("21:9");

    const body = await qwen.build(
      { ...defaultParams(qwen), model: "qwen-image-3.0-pro", resolution: "2K", aspect_ratio: "16:9" },
      { images: ["https://media.test/ref.png"] },
      ctx,
    );
    expect(body).toMatchObject({ model: "qwen-image-3.0-pro", size: "2048*1152" });
    const oneK = await qwen.build(
      { ...defaultParams(qwen), model: "qwen-image-3.0", resolution: "1K", aspect_ratio: "21:9" },
      { images: [] },
      ctx,
    );
    expect(oneK.size).toBe("1512*648");

    // normalizeParams clamps a stored 2K tier back to 1K when the model cannot sell it.
    expect(normalizeParams(qwen, { ...defaultParams(qwen), model: "qwen-image-3.0", resolution: "2K" }).resolution).toBe("1K");
  });
});
