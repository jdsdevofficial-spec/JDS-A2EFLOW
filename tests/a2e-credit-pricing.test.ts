import { describe, expect, it } from "vitest";
import { getDef } from "@/lib/registry";
import { estimateA2eCredits, estimateA2eCreditsFromParams, A2E_PRICING_SOURCE } from "@/lib/a2eCreditPricing";

const def = (id: string) => {
  const model = getDef(id);
  if (!model) throw new Error(`Missing model ${id}`);
  return model;
};

describe("A2E published credit pricing", () => {
  it("records the source and prices only the published A2E image-to-video variants", () => {
    expect(A2E_PRICING_SOURCE).toBe("https://video.a2e.ai/pricing");
    expect(estimateA2eCredits(def("a2e-video"), {
      generation_mode: "image-to-video", model_version: "a2e", video_time: 5, number_of_images: 1, image_url: "source.png",
    })?.credits).toBe(30);
    expect(estimateA2eCredits(def("a2e-video"), {
      generation_mode: "image-to-video", model_version: "a2e-v2", video_time: 5, number_of_images: 2, image_url: "source.png",
    })?.credits).toBe(80);
    expect(estimateA2eCredits(def("a2e-video"), {
      generation_mode: "image-to-video", model_version: "a2e-v2", video_time: 5,
    })).toBeNull();
    expect(estimateA2eCredits(def("a2e-video"), {
      generation_mode: "reference-to-video", model_version: "a2e-v2", video_time: 5,
    })).toBeNull();
    expect(estimateA2eCredits(def("a2e-video"), {
      generation_mode: "image-to-video", model_version: "a2e-v2-flash", video_time: 5,
    })).toBeNull();
  });

  it("prices exact image model, resolution, output-count and reference-fee combinations", () => {
    expect(estimateA2eCredits(def("a2e-image"), { model_type: "a2e-v2", resolution: "2K", max_images: 2 })?.credits).toBe(50);
    expect(estimateA2eCredits(def("a2e-image"), { model_type: "a2e-v3", resolution: "2K" })?.credits).toBe(25);
    expect(estimateA2eCredits(def("a2e-image"), { model_type: "a2e-v3", resolution: "1080P" })?.credits).toBe(10);
    expect(estimateA2eCredits(def("a2e-image"), { model_type: "a2e-v3", resolution: "4K" })).toBeNull();
    expect(estimateA2eCredits(def("a2e-image"), { model_type: "zimage", resolution: "2K", max_images: 2 })?.credits).toBe(16);
    expect(estimateA2eCredits(def("seedream"), {
      model_type: "seedream", model_version: "5.5", resolution: "1.5K", max_images: 2,
      input_images: ["a", "b"],
    })?.credits).toBe(40);
    expect(estimateA2eCredits(def("seedream"), {
      model_type: "seedream", model_version: "5.0-pro", resolution: "2K", max_images: 1,
      input_images: ["a", "b", "c"],
    })?.credits).toBe(27);
  });

  it("maps the published video rate families and keeps unlisted modes unpriced", () => {
    expect(estimateA2eCredits(def("wan-3.0"), {
      model: "wan3.0-video-prime", parameters: { resolution: "720P", duration: 5 }, input: { media: [] },
    })?.credits).toBe(210);
    expect(estimateA2eCredits(def("wan-3.0"), {
      model: "wan3.0-video", parameters: { resolution: "720P", duration: 5 },
      input: { media: [{ type: "reference_video", duration: 4 }] },
    })).toBeNull();
    expect(estimateA2eCredits(def("happyhorse"), {
      mode: "video-edit", resolution: "720P", input_video_seconds: 4,
    })?.credits).toBe(360);
    expect(estimateA2eCredits(def("seedance-2.0"), {
      model_version: "fast", resolution: "720p", duration: 5,
    })?.credits).toBe(150);
    expect(estimateA2eCredits(def("seedance-2.5-flash"), {
      model_version: "2.5-flash", resolution: "720p", duration: 5,
    })).toBeNull();
    expect(estimateA2eCredits(def("kling-3.0"), {
      version: "3.0", model_version: "standard", quality_mode: "pro", mode: "text-to-video", sound: true, duration: 4,
    })?.credits).toBe(210);
  });

  it("prices the documented GPT, Qwen, and Flux rows and refuses unsupported quality formats", () => {
    expect(estimateA2eCredits(def("gpt-image"), {
      model: "gpt-image-2.6-flare", resolution: "2K", quality: "medium", output_format: "png", aspect_ratio: "1:1",
      input_images: ["ref"],
    })?.credits).toBe(46);
    expect(estimateA2eCredits(def("gpt-image"), {
      model: "gpt-image-2.6-flare", resolution: "2K", quality: "high", output_format: "png", aspect_ratio: "1:1",
    })).toBeNull();
    expect(estimateA2eCreditsFromParams(def("gpt-image"), {
      model: "gpt-image-2.6-flare", resolution: "2K", quality: "medium", output_format: "jpeg", aspect_ratio: "16:9",
    })).toBeNull();
    expect(estimateA2eCreditsFromParams(def("a2e-video"), {
      model_version: "a2e-v2", gmode: "image-to-video", video_time: 5,
    })).toBeNull();
    expect(estimateA2eCredits(def("qwen-image"), { model: "qwen-image-3.0-pro", resolution: "2K" })?.credits).toBe(35);
    expect(estimateA2eCredits(def("flux"), { model: "flux-2-pro", resolution: "2K" })?.credits).toBe(18);
  });

  it("applies the published Nano Banana 3 layer-per-task rates and leaves unknown variants unpriced", () => {
    expect(estimateA2eCredits(def("nano-banana"), {
      model: "nano-banana-3-layer-decomposition", image_size: "2K", num_layers: 6,
    })?.credits).toBe(90);
    expect(estimateA2eCredits(def("nano-banana"), {
      model: "nano-banana-2", image_size: "2K",
    })).toBeNull();
  });
});
