import { describe, expect, it } from "vitest";
import { defaultParams, getDef } from "../src/lib/registry";
import { buildRequest } from "../src/lib/engine";
import { estimateFromUsdCatalog } from "../src/lib/usdPricing";
import { fresh, model, useStore, withPrompt } from "./helpers";

/**
 * Wave 1 of the cheap.dev integration: Seedance 1.5, PixVerse V7, and the four tool/audio
 * endpoints (watermark, photobook, Kling custom voice, voice clone) — plus the pricing rows
 * their catalog keys resolve to. The catalog values are the confirmed /dev/pricing entries.
 */
describe("Seedance 1.5", () => {
  const def = getDef("seedance-1.5")!;

  it("lands on the BytePlus seedanceVideo route with the Seedance family limits", () => {
    expect(def.endpoint).toBe("/v1/seedanceVideo/start");
    expect(def.detail!("abc")).toBe("/v1/seedanceVideo/abc");
    expect(def.group).toBe("Seedance");
    expect(def.textLimits).toEqual([{ key: "prompt", max: 5000, source: "Seedance" }]);
  });

  it("sends duration as the string enum the schema declares, not a number", async () => {
    fresh();
    const n = withPrompt(model("seedance-1.5"));
    useStore.getState().updateParams(n.id, { duration: "10", resolution: "480p" });
    const { body, error } = await buildRequest(n.id, true);
    expect(error).toBeUndefined();
    expect(body?.duration).toBe("10");
    expect(body?.resolution).toBe("480p");
  });

  it("prices 480p/720p per second and doubles with generate_audio", () => {
    const prices = {
      seedance_video_480p_per_sec: 0.08,
      seedance_video_720p_per_sec: 0.18,
      seedance_audio_multiplier: 2,
    };
    const units = {
      seedance_video_480p_per_sec: "per_second",
      seedance_video_720p_per_sec: "per_second",
      seedance_audio_multiplier: "multiplier",
    };
    const mdl = { id: "seedance-1.5", name: "Seedance 1.5", endpoint: "/v1/seedanceVideo/start" };
    expect(estimateFromUsdCatalog(prices, units, mdl, { duration: "5", resolution: "480p", generate_audio: false }, { seedance_audio_multiplier: 2 }))
      .toMatchObject({ key: "seedance_video_480p_per_sec", unitUsd: 0.08, unitCount: 5, totalUsd: 0.4 });
    const audio = estimateFromUsdCatalog(prices, units, mdl, { duration: "5", resolution: "720p", generate_audio: true }, { seedance_audio_multiplier: 2 });
    expect(audio).toMatchObject({ key: "seedance_video_720p_per_sec", unitUsd: 0.36, unitCount: 5 });
    expect(audio?.totalUsd).toBeCloseTo(1.8);
  });
});

describe("PixVerse V7", () => {
  const def = getDef("pixverse-v7")!;

  it("lands on the pixverseV7Video route with a 20,000-character prompt cap", () => {
    expect(def.endpoint).toBe("/v1/pixverseV7Video/start");
    expect(def.detail!("abc")).toBe("/v1/pixverseV7Video/abc");
    expect(def.textLimits).toEqual([{ key: "prompt", max: 20000, source: "PixVerse" }]);
  });

  it("builds image-to-video without a prompt and keeps duration numeric", async () => {
    fresh();
    const n = model("pixverse-v7");
    useStore.getState().updateParams(n.id, { mode: "image-to-video", duration: 30 });
    useStore.getState().updateData(n.id, { manual: { image: "https://media.test/frame.png" } });
    const { body, error } = await buildRequest(n.id, true);
    expect(error).toBeUndefined();
    expect(body?.image_urls).toEqual(["https://media.test/frame.png"]);
    expect(body?.duration).toBe(30);
    expect(body).not.toHaveProperty("prompt");
  });

  it("refuses reference mode without any reference wired", async () => {
    fresh();
    const n = withPrompt(model("pixverse-v7"));
    useStore.getState().updateParams(n.id, { mode: "reference-to-video" });
    const { error } = await buildRequest(n.id, true);
    expect(error).toMatch(/reference/i);
  });

  it("prices the four quality tiers per second and drops unpriced reference-video runs", () => {
    const prices = {
      pixverse_v7_480p_per_sec: 0.2,
      pixverse_v7_720p_per_sec: 0.4,
      pixverse_v7_1080p_per_sec: 0.75,
      pixverse_v7_2k_per_sec: 1.35,
    };
    const units = {
      pixverse_v7_480p_per_sec: "per_second",
      pixverse_v7_720p_per_sec: "per_second",
      pixverse_v7_1080p_per_sec: "per_second",
      pixverse_v7_2k_per_sec: "per_second",
    };
    const mdl = { id: "pixverse-v7", name: "PixVerse V7", endpoint: "/v1/pixverseV7Video/start" };
    expect(estimateFromUsdCatalog(prices, units, mdl, { quality: "480p", duration: 10 }))
      .toMatchObject({ key: "pixverse_v7_480p_per_sec", unitUsd: 0.2, unitCount: 10, totalUsd: 2 });
    expect(estimateFromUsdCatalog(prices, units, mdl, { quality: "2k", duration: 10 }))
      .toMatchObject({ key: "pixverse_v7_2k_per_sec", totalUsd: 13.5 });
    expect(estimateFromUsdCatalog(prices, units, mdl, { quality: "720p", duration: 10, reference_video_urls: ["https://x/clip.mp4"] })).toBeNull();
  });
});

describe("Watermark", () => {
  const def = getDef("watermark")!;

  it("is synchronous: no detail route, the result is typed by URL extension", () => {
    expect(def.endpoint).toBe("/v1/watermark/start");
    expect(def.detail).toBeUndefined();
    expect(def.sync!({ data: { result_url: "https://x/out.png" } })).toEqual([{ type: "image", url: "https://x/out.png" }]);
    expect(def.sync!({ data: { result_url: "https://x/out.mp4" } })).toEqual([{ type: "video", url: "https://x/out.mp4" }]);
    expect(def.sync!({ data: {} })).toEqual([]);
  });

  it("builds a text stamp and an image stamp with only the fields each needs", async () => {
    fresh();
    const media = "https://media.test/photo.jpg";
    const text = model("watermark");
    useStore.getState().updateParams(text.id, { watermark_type: "text", text: "A2E Flow", position: "center", fontsize: 40 });
    useStore.getState().updateData(text.id, { manual: { media } });
    const built = await buildRequest(text.id, true);
    expect(built.error).toBeUndefined();
    expect(built.body).toMatchObject({ media_url: media, watermark_type: "text", text: "A2E Flow", position: "center", fontsize: 40 });

    const logo = model("watermark");
    useStore.getState().updateParams(logo.id, { watermark_type: "image", scale_ratio: 0.4 });
    useStore.getState().updateData(logo.id, { manual: { media, logo: "https://media.test/logo.png" } });
    const stamped = await buildRequest(logo.id, true);
    expect(stamped.error).toBeUndefined();
    expect(stamped.body).toMatchObject({ media_url: media, watermark_type: "image", watermark_image_url: "https://media.test/logo.png", scale_ratio: 0.4 });
    expect(stamped.body).not.toHaveProperty("text");
  });

  it("prices at the flat per-use watermark row", () => {
    const mdl = { id: "watermark", name: "Watermark", endpoint: "/v1/watermark/start" };
    expect(estimateFromUsdCatalog({ watermark: 0.01 }, { watermark: "per_use" }, mdl, { media_url: "https://x/a.jpg", watermark_type: "text", text: "hi" }))
      .toMatchObject({ key: "watermark", unit: "per_use", unitCount: 1, totalUsd: 0.01 });
  });
});

describe("Photobook", () => {
  const def = getDef("photobook")!;

  it("builds one face plus optional scene and clothing", () => {
    expect(def.endpoint).toBe("/v1/userPhotobook/start");
    expect(def.detail!("abc")).toBe("/v1/userPhotobook/abc");
    const built = def.build(
      { ...defaultParams(def), total_count: "8", location: "  Tokyo alley at night  ", clothing: "" },
      { face: ["https://media.test/face.png"] },
      { prompt: "", title: "", preview: false, typeOf: () => "image" as const, duration: async () => 0, imageSize: async () => ({ w: 0, h: 0 }) },
    );
    expect(built).toEqual({
      face_image_url: "https://media.test/face.png",
      total_count: 8,
      location: "Tokyo alley at night",
    });
  });

  it("prices the flat setup plus the per-photo charge", () => {
    const prices = { photobook: 0.4, photobook_per_image: 0.1 };
    const units = { photobook: "per_use", photobook_per_image: "per_image" };
    const mdl = { id: "photobook", name: "Photobook", endpoint: "/v1/userPhotobook/start" };
    expect(estimateFromUsdCatalog(prices, units, mdl, { face_image_url: "https://x/f.png", total_count: 4 }))
      .toMatchObject({ key: "photobook", totalUsd: 0.8, basisNote: "4 photos at $0.10 each" });
    expect(estimateFromUsdCatalog(prices, units, mdl, { face_image_url: "https://x/f.png", total_count: 16 }))
      .toMatchObject({ totalUsd: 2, basisNote: "16 photos at $0.10 each" });
  });
});

describe("Kling custom voice", () => {
  const def = getDef("kling-voice")!;

  it("polls the asset list and picks its own record by task id", () => {
    expect(def.endpoint).toBe("/v1/klingAssets/voices");
    expect(def.detail!("whatever")).toBe("/v1/klingAssets");
    const list = [
      { _id: "other", status: "succeed" },
      { _id: "mine", status: "succeed", asset_id: "kv-7", trial_url: "https://x/t.mp3" },
    ];
    expect(def.pick!(list, "mine")).toMatchObject({ asset_id: "kv-7" });
    expect(def.pick!(list, "missing")).toBeNull();
  });

  it("trims the asset name to the documented 20 characters and reports the asset id", async () => {
    fresh();
    const n = model("kling-voice");
    useStore.getState().updateData(n.id, { title: "abcdefghijklmnopqrstuvw", manual: { sample: "https://media.test/voice.wav" } });
    const { body, error } = await buildRequest(n.id, true);
    expect(error).toBeUndefined();
    expect(body?.name).toBe("abcdefghijklmnopqrst");
    expect(body?.voice_url).toBe("https://media.test/voice.wav");
    expect(def.textResult!({ asset_id: "kv-7" })).toContain("kv-7");
  });

  it("prices at the kling_custom_voice per-use row", () => {
    const mdl = { id: "kling-voice", name: "Kling Voice", endpoint: "/v1/klingAssets/voices" };
    expect(estimateFromUsdCatalog({ kling_custom_voice: 0.05 }, { kling_custom_voice: "per_use" }, mdl, { name: "x", voice_url: "https://x/v.wav" }))
      .toMatchObject({ key: "kling_custom_voice", totalUsd: 0.05 });
  });
});

describe("Voice Clone", () => {
  const def = getDef("voice-clone")!;

  it("builds the training request with samples, engine and optional language", () => {
    expect(def.endpoint).toBe("/v1/userVoice/training");
    expect(def.detail!("abc")).toBe("/v1/userVoice/abc");
    const built = def.build(
      { ...defaultParams(def), model: "cartesia", gender: "male", language: " en-US ", denoise: false, enhance_voice_similarity: true },
      { samples: ["https://media.test/a.wav", "https://media.test/b.wav"] },
      { prompt: "", title: "My Clone", preview: false, typeOf: () => "audio" as const, duration: async () => 0, imageSize: async () => ({ w: 0, h: 0 }) },
    );
    expect(built).toEqual({
      name: "My Clone",
      voice_urls: ["https://media.test/a.wav", "https://media.test/b.wav"],
      gender: "male",
      model: "cartesia",
      denoise: false,
      enhance_voice_similarity: true,
      language: "en-US",
    });
    expect(def.textResult!({ current_status: "completed", speaker_id: "spk_9" })).toContain("spk_9");
    expect(def.textResult!({ current_status: "processing" })).toBeUndefined();
  });

  it("prices per engine against the voice_clone_model_costs rows", () => {
    const prices = {
      "voice_clone_model_costs.a2e": 0,
      "voice_clone_model_costs.cartesia": 1,
      "voice_clone_model_costs.minimax": 2,
      "voice_clone_model_costs.elevenlabs": 2,
    };
    const units = {
      "voice_clone_model_costs.a2e": "per_use",
      "voice_clone_model_costs.cartesia": "per_use",
      "voice_clone_model_costs.minimax": "per_use",
      "voice_clone_model_costs.elevenlabs": "per_use",
    };
    const mdl = { id: "voice-clone", name: "Voice Clone", endpoint: "/v1/userVoice/training" };
    expect(estimateFromUsdCatalog(prices, units, mdl, { model: "a2e", name: "x", voice_urls: ["https://x/a.wav"] }))
      .toMatchObject({ key: "voice_clone_model_costs.a2e", totalUsd: 0 });
    expect(estimateFromUsdCatalog(prices, units, mdl, { model: "minimax", name: "x", voice_urls: ["https://x/a.wav"] }))
      .toMatchObject({ key: "voice_clone_model_costs.minimax", totalUsd: 2 });
  });
});

describe("upscale pricing by source and factor", () => {
  const prices = {
    upscale_image: 0.02,
    upscale_video_per_second: 0.02,
    upscale_kie_image_2k: 0.1,
    upscale_kie_image_4k: 0.2,
    upscale_kie_image_8k: 0.4,
    upscale_v2_standard_1080p_per_second: 0.04,
    upscale_v2_standard_2k_per_second: 0.08,
    upscale_v2_professional_1080p_per_second: 0.04,
    upscale_v2_professional_2k_per_second: 0.08,
  };
  const units: Record<string, string> = {
    upscale_image: "per_use",
    upscale_video_per_second: "per_second",
    upscale_kie_image_2k: "per_use",
    upscale_kie_image_4k: "per_use",
    upscale_kie_image_8k: "per_use",
    upscale_v2_standard_1080p_per_second: "per_second",
    upscale_v2_standard_2k_per_second: "per_second",
    upscale_v2_professional_1080p_per_second: "per_second",
    upscale_v2_professional_2k_per_second: "per_second",
  };
  const mdl = { id: "upscale", name: "Upscale", endpoint: "/v1/userUpscale/start" };
  const measured = { inputVideoSecondsMeasured: true, inputVideoSeconds: 8 };

  it("v1 prices images per use and measured videos per second", () => {
    expect(estimateFromUsdCatalog(prices, units, mdl, { model_version: "v1", source_url: "https://x/a.png" }))
      .toMatchObject({ key: "upscale_image", totalUsd: 0.02 });
    expect(estimateFromUsdCatalog(prices, units, mdl, { model_version: "v1", source_url: "https://x/a.mp4" }, undefined, measured))
      .toMatchObject({ key: "upscale_video_per_second", unitCount: 8, totalUsd: 0.16 });
    // An unmeasurable source (an image, or a probe failure) stays on the per-use row — the same
    // tradeoff Head Swap makes — while a measured video never pays the flat rate.
    expect(estimateFromUsdCatalog(prices, units, mdl, { model_version: "v1", source_url: "https://x/a.mp4" }))
      .toMatchObject({ key: "upscale_image", totalUsd: 0.02 });
  });

  it("kie_image prices by factor and refuses factor 1", () => {
    expect(estimateFromUsdCatalog(prices, units, mdl, { model_version: "kie_image", upscale_factor: 2 }))
      .toMatchObject({ key: "upscale_kie_image_2k", totalUsd: 0.1 });
    expect(estimateFromUsdCatalog(prices, units, mdl, { model_version: "kie_image", upscale_factor: 8 }))
      .toMatchObject({ key: "upscale_kie_image_8k", totalUsd: 0.4 });
    expect(estimateFromUsdCatalog(prices, units, mdl, { model_version: "kie_image", upscale_factor: 1 })).toBeNull();
  });

  it("v2 prices measured video seconds at the standard tier; 4K stays unpriced", () => {
    expect(estimateFromUsdCatalog(prices, units, mdl, { model_version: "v2", mediakit_resolution: "2k" }, undefined, measured))
      .toMatchObject({ key: "upscale_v2_standard_2k_per_second", unitCount: 8, totalUsd: 0.64 });
    expect(estimateFromUsdCatalog(prices, units, mdl, { model_version: "v2", mediakit_resolution: "4k" }, undefined, measured)).toBeNull();
    expect(estimateFromUsdCatalog(prices, units, mdl, { model_version: "v2", mediakit_resolution: "1080p" })).toBeNull();
  });
});
