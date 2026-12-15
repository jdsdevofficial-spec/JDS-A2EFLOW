import { describe, expect, it } from "vitest";
import { defaultParams, getDef } from "../src/lib/registry";
import { rv } from "../src/lib/registry/helpers";

const ctx = {
  prompt: "",
  title: "",
  preview: false,
  typeOf: () => "video" as const,
  duration: async () => 0,
  imageSize: async () => ({ w: 1024, h: 1024 }),
};

describe("Cheap.dev OpenAPI model coverage", () => {
  it("exposes both documented Nano Banana 3 variants and their model-specific controls", async () => {
    const nano = getDef("nano-banana")!;
    const params = defaultParams(nano);
    const model = nano.fields.find((field) => field.key === "model")!;
    const options = rv(model.options, params)!.map((option) => option.value);
    expect(options).toContain("nano-banana-3");
    expect(options).toContain("nano-banana-3-layer-decomposition");

    const size = nano.fields.find((field) => field.key === "image_size")!;
    expect(rv(size.options, { ...params, model: "nano-banana-3" })?.map((option) => option.value)).toContain("8K");
    expect(rv(nano.fields.find((field) => field.key === "num_layers")!.options, params)?.map((option) => option.value)).toEqual(["3", "4", "5", "6"]);

    const body = await nano.build(
      { ...params, model: "nano-banana-3-layer-decomposition", image_size: "4K", num_layers: "5" },
      { images: ["https://media.test/source.png"] },
      ctx,
    );
    expect(body).toMatchObject({
      model: "nano-banana-3-layer-decomposition",
      input_images: ["https://media.test/source.png"],
      aspect_ratio: "auto",
      image_size: "4K",
      num_layers: 5,
    });
  });

  it("requires one source video for ThinkSound and builds its documented request body", async () => {
    const thinkSound = getDef("think-sound")!;
    const params = { ...defaultParams(thinkSound), caption: "Rain on a tin roof", cot_description: "Soft distant thunder", seed: "123" };
    expect(thinkSound.endpoint).toBe("/v1/thinkSound/start");
    const video = thinkSound.ports.find((port) => port.id === "video")!;
    expect(typeof video.min === "function" ? video.min(params) : video.min).toBe(1);
    expect(await thinkSound.build(params, { video: ["https://media.test/clip.mp4"] }, ctx)).toEqual({
      video_url: "https://media.test/clip.mp4",
      caption: "Rain on a tin roof",
      cot_description: "Soft distant thunder",
      seed: 123,
    });
  });
});
