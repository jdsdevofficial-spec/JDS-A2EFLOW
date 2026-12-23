import { describe, expect, it } from "vitest";
import { getDef } from "@/lib/registry";
import { estimateA2eCredits, estimateA2eCreditsFromParams, A2E_PRICING_SOURCE } from "@/lib/a2eCreditPricing";

const def = (id: string) => {
  const model = getDef(id);
  if (!model) throw new Error(`Missing model ${id}`);
  return model;
};

describe("A2E published credit pricing", () => {
  it("records the source and prices published A2E video rates, including V2 reference mode", () => {
    expect(A2E_PRICING_SOURCE).toBe("https://video.a2e.ai/pricing");
    expect(estimateA2eCredits(def("a2e-video"), {
      generation_mode: "image-to-video", model_version: "a2e", video_time: 5, number_of_images: 1, image_url: "source.png",
    })?.credits).toBe(30);
    expect(estimateA2eCredits(def("a2e-video"), {
      generation_mode: "image-to-video", model_version: "a2e-v2", video_time: 5, number_of_images: 2, image_url: "source.png",
    })?.credits).toBe(80);
    expect(estimateA2eCredits(def("a2e-video"), {
      generation_mode: "image-to-video", model_version: "a2e-v2", video_time: 5,
    })?.credits).toBe(40);
    expect(estimateA2eCredits(def("a2e-video"), {
      generation_mode: "reference-to-video", model_version: "a2e-v2", video_time: 5,
      generation_params: { reference_assets: [{ type: "image", url: "reference.png" }] },
    })).toMatchObject({ credits: 40, basis: expect.stringContaining("8 credits/s") });
    expect(estimateA2eCredits(def("a2e-video"), {
      generation_mode: "reference-to-video", model_version: "a2e-v2", video_time: 5,
      number_of_images: 2, generation_params: { reference_assets: [{ type: "video", url: "reference.mp4" }] },
    })?.credits).toBe(80);
    expect(estimateA2eCredits(def("a2e-video"), {
      generation_mode: "reference-to-video", model_version: "a2e-v2", video_time: 5,
    })?.credits).toBe(40);
    expect(estimateA2eCredits(def("a2e-video"), {
      generation_mode: "text-to-video", model_version: "a2e", video_time: 5,
    })?.credits).toBe(30);
    expect(estimateA2eCredits(def("a2e-video"), {
      generation_mode: "reference-to-video", model_version: "a2e-v2-flash", video_time: 5,
      generation_params: { reference_assets: [{ type: "image", url: "reference.png" }] },
    })?.credits).toBe(30);
    expect(estimateA2eCredits(def("a2e-video"), {
      generation_mode: "image-to-video", model_version: "a2e-v2-flash", video_time: 5,
    })?.credits).toBe(30);
  });

  it("prices exact image model, resolution, output-count and reference-fee combinations", () => {
    expect(estimateA2eCredits(def("a2e-image"), { model_type: "a2e-v2", resolution: "2K", max_images: 2 })?.credits).toBe(50);
    expect(estimateA2eCredits(def("a2e-image"), { model_type: "a2e-v3", resolution: "1080P", max_images: 1 })?.credits).toBe(10);
    expect(estimateA2eCredits(def("a2e-image"), { model_type: "a2e-v3", resolution: "2K", max_images: 2 })?.credits).toBe(50);
    expect(estimateA2eCredits(def("a2e-image"), { model_type: "a2e-v3", resolution: "4K" })).toBeNull();
    expect(estimateA2eCreditsFromParams(def("a2e-image"), { model_type: "a2e-v3", resolution: "1080P", max_images: 3 })?.credits).toBe(30);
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
      model_version: "2.5-flash", resolution: "480p", duration: 5,
    })?.credits).toBe(175);
    expect(estimateA2eCredits(def("seedance-2.5-flash"), {
      model_version: "2.5-flash", resolution: "720p", duration: 5,
    })?.credits).toBe(380);
    expect(estimateA2eCredits(def("seedance-2.5-flash"), {
      model_version: "2.5-flash", resolution: "480p", duration: 5, video_urls: ["ref.mp4"],
    })).toBeNull();
    expect(estimateA2eCredits(def("kling-3.0"), {
      version: "3.0", model_version: "standard", quality_mode: "pro", mode: "text-to-video", sound: true, duration: 4,
    })?.credits).toBe(220);
    expect(estimateA2eCredits(def("kling-3.0"), {
      version: "3.0", model_version: "standard", quality_mode: "std", mode: "text-to-video", sound: true, duration: 5,
    })?.credits).toBe(200);
    expect(estimateA2eCredits(def("kling-3.0"), {
      version: "3.0", model_version: "standard", quality_mode: "4k", mode: "text-to-video", duration: 5,
    })?.credits).toBe(700);
    expect(estimateA2eCredits(def("kling-3.0"), {
      version: "3.0", model_version: "fast", resolution: "720p", mode: "text-to-video", duration: 5,
    })?.credits).toBe(175);
    expect(estimateA2eCredits(def("kling-3.0"), {
      version: "3.0", model_version: "fast", resolution: "1080p", mode: "image-to-video", duration: 5,
    })?.credits).toBe(225);
    expect(estimateA2eCredits(def("kling-omni"), { mode: "std", duration: 5 })?.credits).toBe(225);
    expect(estimateA2eCredits(def("kling-omni"), { mode: "pro", duration: 5 })?.credits).toBe(285);
    expect(estimateA2eCredits(def("kling-omni"), { mode: "4k", duration: 5 })?.credits).toBe(700);
    expect(estimateA2eCredits(def("kling-4.0"), { version: "4.0", mode: "text-to-video", resolution: "720p", duration: 5 })?.credits).toBe(400);
    expect(estimateA2eCredits(def("kling-4.0"), { version: "4.0", mode: "image-to-video", resolution: "1080p", duration: 5 })?.credits).toBe(600);
    expect(estimateA2eCredits(def("kling-4.0"), { version: "4.0", mode: "reference-to-video", resolution: "720p", duration: 5 })).toBeNull();
    expect(estimateA2eCredits(def("kling-4.5"), { version: "4.5", mode: "text-to-video", resolution: "480p", duration: 5 })?.credits).toBe(175);
    expect(estimateA2eCredits(def("kling-4.5"), { version: "4.5", mode: "image-to-video", resolution: "1080p", duration: 5 })?.credits).toBe(625);
    expect(estimateA2eCredits(def("pixverse-v7"), { quality: "480p", duration: 5 })?.credits).toBe(100);
    expect(estimateA2eCredits(def("pixverse-v7"), { quality: "720p", duration: 5 })?.credits).toBe(200);
    expect(estimateA2eCredits(def("pixverse-v7"), { quality: "1080p", duration: 5 })?.credits).toBe(375);
    expect(estimateA2eCredits(def("pixverse-v7"), { quality: "2k", duration: 5 })?.credits).toBe(675);
    expect(estimateA2eCredits(def("wan-spicy"), {
      model: "wan2.7-i2v-spicy", resolution: "720p", duration: 5,
    })?.credits).toBe(250);
    expect(estimateA2eCredits(def("wan-spicy"), {
      model: "wan2.2-i2v-spicy", resolution: "480p", duration: 5,
    })?.credits).toBe(50);
  });

  it("matches current Happy Wan and Photobook rates", () => {
    expect(estimateA2eCredits(def("happy-wan"), {
      model: "happy-wan", parameters: { resolution: "480P", duration: 4 }, input: { media: [] },
    })?.credits).toBe(100);
    expect(estimateA2eCredits(def("happy-wan"), {
      model: "happy-wan", parameters: { resolution: "720P", duration: 4 }, input: { media: [] },
    })?.credits).toBe(200);
    expect(estimateA2eCredits(def("happy-wan"), {
      model: "happy-wan", parameters: { resolution: "1080P", duration: 4 }, input: { media: [] },
    })?.credits).toBe(400);
    expect(estimateA2eCredits(def("photobook"), { total_count: 16 })?.credits).toBe(160);
    expect(estimateA2eCredits(def("photobook"), { total_count: 8 })?.credits).toBe(80);
    expect(estimateA2eCredits(def("photobook"), { total_count: 5 })).toBeNull();
  });

  it("prices published fixed-fee tools and voice clone tiers", () => {
    expect(estimateA2eCredits(def("product-avatar"), {})?.credits).toBe(10);
    expect(estimateA2eCredits(def("voice-clone"), { model: "a2e" })?.credits).toBe(0);
    expect(estimateA2eCredits(def("voice-clone"), { model: "cartesia" })?.credits).toBe(100);
    expect(estimateA2eCredits(def("voice-clone"), { model: "minimax" })?.credits).toBe(200);
    expect(estimateA2eCredits(def("voice-clone"), { model: "elevenlabs" })?.credits).toBe(200);
    expect(estimateA2eCredits(def("voice-clone"), { model: "unknown" })).toBeNull();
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
    })?.credits).toBe(40);
    expect(estimateA2eCreditsFromParams(def("a2e-video"), {
      model_version: "a2e-v2", gmode: "reference-to-video", video_time_sel: "5",
    }, 0, { refImages: ["reference.png"] })?.credits).toBe(40);
    expect(estimateA2eCreditsFromParams(def("a2e-video"), {
      model_version: "a2e-v2", gmode: "reference-to-video", video_time_sel: "10",
    }, 0, { refVideos: ["reference.mp4"], refAudios: ["reference.mp3"] })?.credits).toBe(80);
    expect(estimateA2eCreditsFromParams(def("a2e-video"), {
      model_version: "a2e-v2", gmode: "reference-to-video", video_time_sel: "5",
    })?.credits).toBe(40);
    expect(estimateA2eCredits(def("qwen-image"), { model: "qwen-image-3.0-pro", resolution: "2K" })?.credits).toBe(35);
    expect(estimateA2eCredits(def("flux"), { model: "flux-2-pro", resolution: "2K" })?.credits).toBe(18);
    expect(estimateA2eCredits(def("flux"), { model: "flux-3-klein", resolution: "1K" })?.credits).toBe(12);
    expect(estimateA2eCredits(def("flux"), { model: "flux-3-klein", resolution: "2K" })?.credits).toBe(25);
    expect(estimateA2eCredits(def("flux"), { model: "flux-3-klein", resolution: "4K" })?.credits).toBe(25);
    expect(estimateA2eCredits(def("grok-image"), {})?.credits).toBe(12);
    expect(estimateA2eCredits(def("bg-removal"), {})?.credits).toBe(0);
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
