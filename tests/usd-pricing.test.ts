import { describe, expect, it } from "vitest";
import { creditsToUsdAtRate, estimateFromUsdCatalog, formatUsd, gatewayCoinsToUsd, usdEstimateBasis } from "../src/lib/usdPricing";

describe("user-entered provider credit equivalents", () => {
  it("converts credits only with a positive finite per-profile USD rate", () => {
    expect(creditsToUsdAtRate(250, 0.012)).toBeCloseTo(3);
    expect(creditsToUsdAtRate(10, undefined)).toBeNull();
    expect(creditsToUsdAtRate(10, 0)).toBeNull();
    expect(creditsToUsdAtRate(10, Number.NaN)).toBeNull();
  });
});

describe("reported gateway charges", () => {
  it("converts legacy coin amounts to the observed USD charge without using them as estimates", () => {
    expect(gatewayCoinsToUsd(15)).toBeCloseTo(0.15);
    expect(formatUsd(gatewayCoinsToUsd(15))).toBe("$0.15");
    expect(gatewayCoinsToUsd(10)).toBeCloseTo(0.1);
  });
});

describe("live USD catalog estimates", () => {
  it("uses the exact per-use text-to-image feature without inventing output-count pricing", () => {
    const result = estimateFromUsdCatalog(
      { text2image_a2e_v3_2k: 0.25 },
      { text2image_a2e_v3_2k: "per_use" },
      { id: "a2e-image", name: "A2E Image", endpoint: "/v1/userText2Image/start" },
      { model_type: "a2e-v3", resolution: "2K", max_images: 3 },
    );
    expect(result?.key).toBe("text2image_a2e_v3_2k");
    expect(result?.unitUsd).toBe(0.25);
    expect(result?.unitCount).toBe(1);
    expect(result?.totalUsd).toBeCloseTo(0.25);
    expect(result?.unit).toBe("per_use");
  });

  it("maps A2E Image v2 preset resolutions to Cheap.dev's text2image_a2e_* catalog keys", () => {
    const prices = { text2image_a2e_1k: 0.1, text2image_a2e_1080p: 0.1, text2image_a2e_2k: 0.25 };
    const units = { text2image_a2e_1k: "per_use", text2image_a2e_1080p: "per_use", text2image_a2e_2k: "per_use" };
    const model = { id: "a2e-image", name: "A2E Image", endpoint: "/v1/userText2Image/start" };
    expect(estimateFromUsdCatalog(prices, units, model, { model_type: "a2e-v2", resolution: "1K", max_images: 1 }))
      .toMatchObject({ key: "text2image_a2e_1k", unitUsd: 0.1, unitCount: 1, unit: "per_use", totalUsd: 0.1 });
    expect(estimateFromUsdCatalog(prices, units, model, { model_type: "a2e-v2", resolution: "1080P", max_images: 1 }))
      .toMatchObject({ key: "text2image_a2e_1080p", unitUsd: 0.1, unitCount: 1, unit: "per_use", totalUsd: 0.1 });
    expect(estimateFromUsdCatalog(prices, units, model, { model_type: "a2e-v2", resolution: "2K", max_images: 2 }))
      .toMatchObject({ key: "text2image_a2e_2k", unitUsd: 0.25, unitCount: 1, unit: "per_use", totalUsd: 0.25 });
    expect(estimateFromUsdCatalog(prices, units, model, { model_type: "a2e-v2", resolution: "", max_images: 1 })).toBeNull();
  });

  it("prices Actor Swap by version against the per-second factor rows", () => {
    const prices = { actor_swap_per_second_factor: 0.06, actor_swap_v2_per_second_factor: 0.1 };
    const units = { actor_swap_per_second_factor: "per_second", actor_swap_v2_per_second_factor: "per_second" };
    const mdl = { id: "actorSwap", name: "Actor Swap", endpoint: "/v1/actorSwap/start" };
    const measured = { inputVideoSecondsMeasured: true, inputVideoSeconds: 8 };
    expect(estimateFromUsdCatalog(prices, units, mdl, { model_version: "v1" }, undefined, measured))
      .toMatchObject({ key: "actor_swap_per_second_factor", unit: "per_second", unitCount: 8, totalUsd: 0.48 });
    expect(estimateFromUsdCatalog(prices, units, mdl, { model_version: "v2" }, undefined, measured))
      .toMatchObject({ key: "actor_swap_v2_per_second_factor", unit: "per_second", unitCount: 8, totalUsd: 0.8 });
    // Without measured control-video metadata there are no seconds to multiply — no estimate.
    expect(estimateFromUsdCatalog(prices, units, mdl, { model_version: "v1" })).toBeNull();
  });

  it("prices Head Swap per use on photos and per second on measured video targets", () => {
    const prices = { head_swap: 0.1, head_swap_video_per_second_factor: 0.06 };
    const units = { head_swap: "per_use", head_swap_video_per_second_factor: "per_second" };
    const mdl = { id: "headSwap", name: "Head Swap", endpoint: "/v1/headSwap/start" };
    expect(estimateFromUsdCatalog(prices, units, mdl, { image_url: "https://x/h.jpg", target_image_url: "https://x/b.jpg" }))
      .toMatchObject({ key: "head_swap", unit: "per_use", unitCount: 1, totalUsd: 0.1 });
    const measured = { inputVideoSecondsMeasured: true, inputVideoSeconds: 12.5 };
    expect(estimateFromUsdCatalog(prices, units, mdl, { image_url: "https://x/h.jpg", target_image_url: "https://x/s.mp4" }, undefined, measured))
      .toMatchObject({ key: "head_swap_video_per_second_factor", unit: "per_second", unitCount: 12.5, totalUsd: 0.75 });
  });

  it("multiplies per-second USD by requested duration and output count", () => {
    const result = estimateFromUsdCatalog(
      { kling40_flash_video_720p_per_second: 0.5 },
      { kling40_flash_video_720p_per_second: "per_second" },
      { id: "kling-4.0", name: "Kling 4.0", endpoint: "/v1/klingVideo/start" },
      { version: "4.0-flash", mode: "text-to-video", resolution: "720p", duration: 5 },
    );
    expect(result?.unitCount).toBe(5);
    expect(result?.totalUsd).toBeCloseTo(2.5);
  });

  it("joins Nano Banana 3 to the exact resolution feature key", () => {
    const result = estimateFromUsdCatalog(
      { nano_banana_3_1k: 0.1, nano_banana_3_2k: 0.15, nano_banana_3_4k: 0.25, nano_banana_3_8k: 0.45 },
      { nano_banana_3_1k: "per_use", nano_banana_3_2k: "per_use", nano_banana_3_4k: "per_use", nano_banana_3_8k: "per_use" },
      { id: "nano-banana", name: "Nano Banana", endpoint: "/v1/userNanoBanana/start" },
      { model: "nano-banana-3", image_size: "4K" },
    );
    expect(result).toMatchObject({ key: "nano_banana_3_4k", unitUsd: 0.25, unit: "per_use" });
  });

  it("prices ThinkSound only from its exact per-output feature", () => {
    const result = estimateFromUsdCatalog(
      { thinksound: 0.1, suno_generate: 0.08 },
      { thinksound: "per_output", suno_generate: "per_use" },
      { id: "think-sound", name: "ThinkSound", endpoint: "/v1/thinkSound/start" },
      { video_url: "https://example.test/source.mp4", caption: "Rain" },
    );
    expect(result).toMatchObject({ key: "thinksound", unitUsd: 0.1, unit: "per_output", totalUsd: 0.1 });
  });

  it("uses the dedicated Kling 3 motion-control rate, not the standard video rate", () => {
    const prices = { kling30_motion_control_pro_per_second: 0.14, kling30_video_pro_per_second: 0.09 };
    const units = { kling30_motion_control_pro_per_second: "per_second", kling30_video_pro_per_second: "per_second" };
    const result = estimateFromUsdCatalog(
      prices,
      units,
      { id: "kling-3.0", endpoint: "/v1/klingVideo/start" },
      { version: "3.0", mode: "motion-control", quality_mode: "pro", duration: 5, video_url: "https://example.test/motion.mp4" },
    );
    expect(result?.key).toBe("kling30_motion_control_pro_per_second");
    expect(result?.totalUsd).toBeCloseTo(0.7);
    expect(estimateFromUsdCatalog(prices, units, { id: "kling-3.0", endpoint: "/v1/klingVideo/start" }, {
      version: "3.0", mode: "motion-control", quality_mode: "pro", duration: 5, sound: true,
    })?.totalUsd).toBeCloseTo(0.7);
  });

  it("restricts Wan 2.6 to 720p/1080p and prices Wan 2.6 Flash with the audio multiplier", async () => {
    const { getDef, normalizeParams } = await import("../src/lib/registry");
    const wan26 = getDef("wan-2.6")!;
    const wan25 = getDef("wan-2.5")!;
    const resOpts = (def: typeof wan26) =>
      ((def.fields.find((f) => f.key === "resolution") as any).options as { value: string }[]).map((x) => x.value);

    expect(resOpts(wan26)).toEqual(["720p", "1080p"]);
    expect(resOpts(wan25)).toEqual(["480p", "720p", "1080p"]);
    expect(normalizeParams(wan26, { resolution: "480p" }).resolution).toBe("720p");
    expect(wan26.validate?.({ resolution: "480p" }, {})).toContain("720p or 1080p");

    const prices = {
      wan26_image2video_720p_per_sec: 0.08,
      wan26_image2video_1080p_per_sec: 0.1,
      wan26_flash_image2video_720p_per_sec: 0.02,
      wan26_flash_image2video_1080p_per_sec: 0.03,
    };
    const units = Object.fromEntries(Object.keys(prices).map((k) => [k, "per_second"]));
    const multipliers = { wan26_flash_audio_multiplier: 2 };
    const model = { id: "wan-2.6", endpoint: "/v1/userWan25/start" };
    const img = "https://example.test/frame.png";

    expect(estimateFromUsdCatalog(prices, units, model, { model: "wan2.6-i2v", image_url: img, resolution: "480p", duration: 5 })).toBeNull();
    expect(estimateFromUsdCatalog(prices, units, model, { model: "wan2.6-i2v", image_url: img, resolution: "720p", duration: 5 }))
      .toMatchObject({ key: "wan26_image2video_720p_per_sec", unitUsd: 0.08, totalUsd: 0.4 });
    expect(estimateFromUsdCatalog(prices, units, model, { model: "wan2.6-i2v-flash", image_url: img, resolution: "720p", duration: 5, audio: false }, multipliers))
      .toMatchObject({ key: "wan26_flash_image2video_720p_per_sec", unitUsd: 0.02, totalUsd: 0.1 });
    expect(estimateFromUsdCatalog(prices, units, model, { model: "wan2.6-i2v-flash", image_url: img, resolution: "720p", duration: 5, audio: true }, multipliers))
      .toMatchObject({ key: "wan26_flash_image2video_720p_per_sec", unitUsd: 0.04, totalUsd: 0.2 });
    expect(estimateFromUsdCatalog(prices, units, model, { model: "wan2.6-i2v-flash", image_url: img, resolution: "1080p", duration: 5, audio: true }, multipliers))
      .toMatchObject({ key: "wan26_flash_image2video_1080p_per_sec", unitUsd: 0.06, totalUsd: 0.3 });
    expect(estimateFromUsdCatalog(prices, units, model, { model: "wan2.6-i2v-flash", image_url: img, resolution: "720p", duration: 5, audio: true })).toBeNull();
  });

  it("prices Wan 2.6 Reference for image-only inputs and fails closed when video inputs are present", () => {
    const prices = {
      wan26_r2v_flash_720p_no_audio_per_sec: 0.02,
      wan26_r2v_flash_720p_audio_per_sec: 0.04,
      wan26_r2v_flash_1080p_no_audio_per_sec: 0.03,
      wan26_r2v_flash_1080p_audio_per_sec: 0.05,
      wan26_r2v_std_720p_per_sec: 0.08,
      wan26_r2v_std_1080p_per_sec: 0.1,
    };
    const units = Object.fromEntries(Object.keys(prices).map((k) => [k, "per_second"]));
    const model = { id: "wan-2.6-r2v", endpoint: "/v1/userWan26R2V/start" };

    expect(estimateFromUsdCatalog(prices, units, model, {
      model: "wan2.6-r2v-flash", reference_durations: [0], duration: "5", resolution: "720p", audio: true,
    })).toMatchObject({ key: "wan26_r2v_flash_720p_audio_per_sec", unitUsd: 0.04, totalUsd: 0.2 });
    expect(estimateFromUsdCatalog(prices, units, model, {
      model: "wan2.6-r2v-flash", reference_durations: [0], duration: "5", resolution: "720p", audio: false,
    })).toMatchObject({ key: "wan26_r2v_flash_720p_no_audio_per_sec", unitUsd: 0.02, totalUsd: 0.1 });
    expect(estimateFromUsdCatalog(prices, units, model, {
      model: "wan2.6-r2v-flash", reference_durations: [0], duration: "5", resolution: "1080p", audio: true,
    })).toMatchObject({ key: "wan26_r2v_flash_1080p_audio_per_sec", unitUsd: 0.05, totalUsd: 0.25 });
    expect(estimateFromUsdCatalog(prices, units, model, {
      model: "wan2.6-r2v", reference_durations: [0], duration: "5", resolution: "1080p", audio: true,
    })).toMatchObject({ key: "wan26_r2v_std_1080p_per_sec", unitUsd: 0.1, totalUsd: 0.5 });
    expect(estimateFromUsdCatalog(prices, units, model, {
      model: "wan2.6-r2v-flash", reference_durations: [5], duration: "5", resolution: "720p", audio: true,
    })).toBeNull();
    expect(estimateFromUsdCatalog(prices, units, model, {
      model: "wan2.6-r2v-flash", duration: "5", resolution: "720p", audio: true,
    })).toBeNull();
  });

  it("restricts Wan 2.7 to 720p/1080p and limits pricing to its cataloged image-to-video modes", async () => {
    const { getDef, normalizeParams } = await import("../src/lib/registry");
    const wan27 = getDef("wan-2.7")!;
    const resOpts = ((wan27.fields.find((f) => f.key === "resolution") as any).options as { value: string }[]).map((x) => x.value);
    expect(resOpts).toEqual(["720p", "1080p"]);
    expect(normalizeParams(wan27, { resolution: "480p" }).resolution).toBe("720p");
    expect(wan27.validate?.({ resolution: "480p", task_type: "first_frame" }, { refImages: [], refVideos: [] })).toContain("720p or 1080p");

    const prices = {
      wan27_image2video_720p_per_sec: 0.08,
      wan27_image2video_1080p_per_sec: 0.1,
      wan27_image: 0.02,
      wan27_image_pro: 0.05,
      wan_spicy_27_720p_per_sec: 0.5,
      wan_spicy_27_1080p_per_sec: 0.75,
    };
    const units = {
      wan27_image2video_720p_per_sec: "per_second",
      wan27_image2video_1080p_per_sec: "per_second",
      wan27_image: "per_use",
      wan27_image_pro: "per_use",
      wan_spicy_27_720p_per_sec: "per_second",
      wan_spicy_27_1080p_per_sec: "per_second",
    };
    const model = { id: "wan-2.7", endpoint: "/v1/userWan25/start" };
    expect(estimateFromUsdCatalog(prices, units, model, {
      model: "wan2.7-i2v", task_type: "first_frame", image_url: "https://example.test/frame.png", resolution: "720p", duration: 5,
    })).toMatchObject({ key: "wan27_image2video_720p_per_sec", totalUsd: 0.4 });
    expect(estimateFromUsdCatalog(prices, units, model, {
      model: "wan2.7-i2v", task_type: "first_frame", image_url: "https://example.test/frame.png", resolution: "1080p", duration: 5,
    })).toMatchObject({ key: "wan27_image2video_1080p_per_sec", totalUsd: 0.5 });
    expect(estimateFromUsdCatalog(prices, units, model, {
      model: "wan2.7-i2v", task_type: "first_frame", image_url: "https://example.test/frame.png", resolution: "480p", duration: 5,
    })).toBeNull();
    expect(estimateFromUsdCatalog(prices, units, model, {
      model: "wan2.7-i2v", task_type: "text_to_video", resolution: "720p", duration: 5,
    })).toMatchObject({ key: "wan27_image2video_720p_per_sec", totalUsd: 0.4 });
    expect(estimateFromUsdCatalog(prices, units, model, {
      model: "wan2.7-i2v", task_type: "text_to_video", resolution: "1080p", duration: 5,
    })).toMatchObject({ key: "wan27_image2video_1080p_per_sec", totalUsd: 0.5 });
    expect(estimateFromUsdCatalog(prices, units, model, {
      model: "wan2.7-i2v", task_type: "text_to_video", resolution: "480p", duration: 5,
    })).toBeNull();
    expect(estimateFromUsdCatalog(prices, units, model, {
      model: "wan2.7-i2v", task_type: "reference_image", reference_media: [{ type: "reference_image", url: "https://example.test/ref.png" }], resolution: "720p", duration: 5,
    })).toMatchObject({ key: "wan27_image2video_720p_per_sec", totalUsd: 0.4 });
    expect(estimateFromUsdCatalog(prices, units, model, {
      model: "wan2.7-i2v", task_type: "reference_image", reference_media: [{ type: "reference_image", url: "https://example.test/ref.png" }], resolution: "1080p", duration: 5,
    })).toMatchObject({ key: "wan27_image2video_1080p_per_sec", totalUsd: 0.5 });
    expect(estimateFromUsdCatalog(prices, units, model, {
      model: "wan2.7-i2v", task_type: "reference_image", reference_image_urls: ["https://example.test/ref.png"], resolution: "720p", duration: 5,
    })).toMatchObject({ key: "wan27_image2video_720p_per_sec", totalUsd: 0.4 });
    expect(estimateFromUsdCatalog(prices, units, model, {
      model: "wan2.7-i2v", task_type: "reference_image", reference_media: [{ type: "reference_image", url: "https://example.test/ref.png" }, { type: "reference_video", url: "https://example.test/ref.mp4" }], resolution: "720p", duration: 5,
    })).toBeNull();
    expect(estimateFromUsdCatalog(prices, units, model, {
      model: "wan2.7-i2v", task_type: "video_extend", last_frame_url: "https://example.test/end.png", first_clip_url: "https://example.test/source.mp4", resolution: "720p", duration: 10,
    })).toMatchObject({ key: "wan27_image2video_720p_per_sec", unitCount: 10, totalUsd: 0.8 });
    expect(estimateFromUsdCatalog(prices, units, model, {
      model: "wan2.7-i2v", task_type: "video_extend", first_clip_url: "https://example.test/source.mp4", resolution: "1080p", duration: 10,
    })).toMatchObject({ key: "wan27_image2video_1080p_per_sec", unitCount: 10, totalUsd: 1 });
    expect(estimateFromUsdCatalog(prices, units, model, {
      model: "wan2.7-i2v", task_type: "video_extend", resolution: "720p", duration: 10,
    })).toBeNull();
    expect(estimateFromUsdCatalog(prices, units, model, {
      model: "wan2.7-i2v", task_type: "video_edit", edit_video_url: "https://example.test/source.mp4", resolution: "720p", duration: 5,
    })).toBeNull();
    expect(estimateFromUsdCatalog(prices, units, { id: "wan-2.7-image", endpoint: "/v1/userWan27Image/start" }, {
      model: "wan2.7-image",
    })).toMatchObject({ key: "wan27_image", totalUsd: 0.02 });
    expect(estimateFromUsdCatalog(prices, units, { id: "wan-2.7-image", endpoint: "/v1/userWan27Image/start" }, {
      model: "wan2.7-image-pro",
    })).toMatchObject({ key: "wan27_image_pro", totalUsd: 0.05 });
    expect(estimateFromUsdCatalog(prices, units, { id: "wan-spicy", endpoint: "/v1/userWanSpicy/start" }, {
      model: "wan2.7-i2v-spicy", resolution: "720p", duration: 5,
    })).toMatchObject({ key: "wan_spicy_27_720p_per_sec", totalUsd: 2.5 });
  });

  it("does not estimate HappyWan from output seconds when the request also bills source-video seconds", () => {
    const prices = {
      happywan_video_480p_per_sec: 0.25,
      happywan_video_720p_per_sec: 0.5,
      happywan_video_1080p_per_sec: 1,
    };
    const units = Object.fromEntries(Object.keys(prices).map((k) => [k, "per_second"]));
    const model = { id: "happy-wan", endpoint: "/v1/happyWanVideo/start" };
    expect(estimateFromUsdCatalog(prices, units, model, {
      model: "happy-wan", input: { prompt: "A scene", media: [{ type: "reference_video", url: "https://example.test/ref.mp4" }] },
      parameters: { resolution: "720P", duration: 5, reference_task_type: "reference" },
    })).toBeNull();
    expect(estimateFromUsdCatalog(prices, units, model, {
      model: "happy-wan", input: { prompt: "A scene", media: [{ type: "reference_video", url: "https://example.test/ref.mp4", duration: 4 }, { type: "reference_video", url: "https://example.test/ref2.mp4" }] },
      parameters: { resolution: "720P", duration: 5, reference_task_type: "reference" },
    })).toBeNull();
    expect(estimateFromUsdCatalog(prices, units, model, {
      model: "happy-wan", input: { prompt: "A scene", media: [] },
      parameters: { resolution: "720P", duration: 5, reference_task_type: "auto" },
    })).toMatchObject({ key: "happywan_video_720p_per_sec", totalUsd: 2.5 });
    expect(estimateFromUsdCatalog(prices, units, model, {
      model: "happy-wan", input: { prompt: "Edit", media: [{ type: "reference_video", url: "https://example.test/src.mp4", duration: 10 }] },
      parameters: { resolution: "1080P", reference_task_type: "edit" },
    })).toMatchObject({ key: "happywan_video_1080p_per_sec", unitCount: 20, totalUsd: 20, basisNote: "10s in + 10s out, est. metadata" });
    expect(estimateFromUsdCatalog(prices, units, model, {
      model: "happy-wan", input: { prompt: "Extend", media: [{ type: "reference_video", url: "https://example.test/src.mp4", duration: 10 }] },
      parameters: { resolution: "1080P", duration: 5, reference_task_type: "extend" },
    })).toMatchObject({ key: "happywan_video_1080p_per_sec", unitCount: 15, totalUsd: 15, basisNote: "10s in + 5s out, est. metadata" });
    expect(estimateFromUsdCatalog(prices, units, model, {
      model: "happy-wan", input: { prompt: "Edit", media: [{ type: "reference_video", url: "https://example.test/src.mp4", duration: 10.21 }] },
      parameters: { resolution: "480P", reference_task_type: "edit" },
    })).toMatchObject({ key: "happywan_video_480p_per_sec", unitCount: 20.42, totalUsd: 5.11 });
    expect(estimateFromUsdCatalog(prices, units, model, {
      model: "happy-wan", input: { prompt: "Ref", media: [{ type: "reference_video", url: "https://example.test/ref.mp4", duration: 4 }] },
      parameters: { resolution: "720P", duration: 5, reference_task_type: "reference" },
    })).toMatchObject({ key: "happywan_video_720p_per_sec", unitCount: 9, totalUsd: 4.5 });
  });

  it("does not price Talking Video from the user-entered fallback instead of probed audio duration", () => {
    const result = estimateFromUsdCatalog(
      { talking_video_per_second_factor: 0.06 },
      { talking_video_per_second_factor: "per_second_factor" },
      { id: "talking-video", endpoint: "/v1/talkingVideo/start" },
      { duration: 12, audio_url: "https://example.test/voice.wav" },
    );
    expect(result).toBeNull();
  });

  it("maps documented A2E v2 Flash image-to-video to the shared base row", () => {
    const result = estimateFromUsdCatalog(
      { image2video_base: 0.02 },
      { image2video_base: "per_second" },
      { id: "a2e-video", endpoint: "/v1/userImage2Video/start" },
      { model_version: "a2e-v2-flash", generation_mode: "image-to-video", image_url: "https://example.test/frame.png", video_time: 5, auto_add_audio: true },
    );
    expect(result).toMatchObject({ key: "image2video_base", unitCount: 5, totalUsd: 0.1 });
  });

  it("prices A2E v2 and Flash text-to-video and reference-to-video from their documented per-second rows", () => {
    const prices = { image2video_base: 0.02, image2video_v2_base: 0.03 };
    const units = { image2video_base: "per_second", image2video_v2_base: "per_second" };
    const model = { id: "a2e-video", endpoint: "/v1/userImage2Video/start" };
    expect(estimateFromUsdCatalog(prices, units, model, {
      model_version: "a2e-v2", generation_mode: "text-to-video", video_time: 5,
    })).toMatchObject({ key: "image2video_v2_base", unitCount: 5, totalUsd: 0.15 });
    expect(estimateFromUsdCatalog(prices, units, model, {
      model_version: "a2e-v2-flash", generation_mode: "text-to-video", video_time: 5,
    })).toMatchObject({ key: "image2video_base", unitCount: 5, totalUsd: 0.1 });
    expect(estimateFromUsdCatalog(prices, units, model, {
      model_version: "a2e-v2", generation_mode: "reference-to-video", video_time: 5, number_of_images: 1,
      generation_params: { aspect_ratio: "16:9", reference_assets: [{ asset_id: "video_1", type: "video", url: "https://example.test/ref.mp4" }] },
    })).toMatchObject({ key: "image2video_v2_base", unitCount: 5, totalUsd: 0.15 });
    expect(estimateFromUsdCatalog(prices, units, model, {
      model_version: "a2e-v2-flash", generation_mode: "reference-to-video", video_time: 5, number_of_images: 1,
      generation_params: { aspect_ratio: "16:9", reference_assets: [{ asset_id: "image_1", type: "image", url: "https://example.test/ref.png" }] },
    })).toMatchObject({ key: "image2video_base", unitCount: 5, totalUsd: 0.1 });
    expect(estimateFromUsdCatalog(prices, units, model, {
      model_version: "a2e", generation_mode: "reference-to-video", video_time: 5,
      generation_params: { aspect_ratio: "16:9", reference_assets: [{ asset_id: "video_1", type: "video", url: "https://example.test/ref.mp4" }] },
    })).toBeNull();
    expect(estimateFromUsdCatalog(prices, units, model, {
      model_version: "a2e-v2", generation_mode: "reference-to-video", video_time: 5,
      generation_params: { aspect_ratio: "16:9", reference_assets: [] },
    })).toBeNull();
  });

  it("does not estimate A2E operations whose composite charges are absent from the USD rows", () => {
    const prices = { image2video_base: 0.02, image2video_v2_base: 0.03 };
    const units = { image2video_base: "per_second", image2video_v2_base: "per_second" };
    const model = { id: "a2e-video", endpoint: "/v1/userImage2Video/start" };
    expect(estimateFromUsdCatalog(prices, units, model, {
      model_version: "a2e", generation_mode: "image-to-video", image_url: "https://example.test/frame.png", video_time: 5, auto_add_audio: true,
    })).toBeNull();
    expect(estimateFromUsdCatalog(prices, units, model, {
      model_version: "a2e-v2", generation_mode: "image-to-video", image_url: "https://example.test/frame.png", starting_video_url: "https://example.test/input.mp4", video_time: 5,
    })).toBeNull();
  });

  it("prices Seedance 2.x generated audio from the tier output rate, not the older route multiplier", () => {
    const prices = {
      seedance2_video_mini_480p_per_sec: 0.05,
      seedance2_video_std_480p_per_sec: 0.09,
    };
    const units = {
      seedance2_video_mini_480p_per_sec: "per_second",
      seedance2_video_std_480p_per_sec: "per_second",
    };
    const model = { id: "seedance-2.0", endpoint: "/v1/seedance2Video/start" };
    expect(estimateFromUsdCatalog(prices, units, model, {
      model_version: "mini", resolution: "480p", duration: 5, generate_audio: true,
    })).toMatchObject({ key: "seedance2_video_mini_480p_per_sec", unitCount: 5, totalUsd: 0.25 });
    expect(estimateFromUsdCatalog(prices, units, model, {
      model_version: "standard", resolution: "480p", duration: 5, generate_audio: false,
    })).toMatchObject({ key: "seedance2_video_std_480p_per_sec", unitCount: 5 });
    expect(estimateFromUsdCatalog(prices, units, model, {
      model_version: "standard", resolution: "480p", duration: 5, generate_audio: false,
    })?.totalUsd).toBeCloseTo(0.45);
  });

  it("prices Seedance 2.0, 2.5, and 2.5 Flash with probed video refs and keeps audio refs/edit unpriced", () => {
    const prices = {
      seedance2_video_mini_480p_per_sec_video: 0.04,
      seedance2_video_std_720p_per_sec_video: 0.18,
      seedance2_video_fast_720p_per_sec_video: 0.13,
      seedance25_video_720p_per_sec_video: 0.2,
      seedance25_flash_video_720p_per_sec_video: 0.13,
    };
    const units = Object.fromEntries(Object.keys(prices).map((k) => [k, "per_second"]));
    const m = { id: "seedance-2.5", endpoint: "/v1/seedance2Video/start" };

    // Unmeasured video_urls stays fail-closed.
    expect(estimateFromUsdCatalog(prices, units, m, {
      model_version: "standard", resolution: "720p", duration: 5, video_urls: ["https://example.test/v.mp4"],
    })).toBeNull();
    expect(estimateFromUsdCatalog(prices, units, m, {
      model_version: "standard", resolution: "720p", duration: 5, video_urls: ["https://example.test/v.mp4"], input_video_duration: 5,
    })).toBeNull();

    // Seedance 2.0: input + output directly (no 2/3 floor documented for 2.0).
    const s20 = estimateFromUsdCatalog(prices, units, m, {
      model_version: "standard", resolution: "720p", duration: 5, video_urls: ["https://example.test/v.mp4"], input_video_duration: 5,
    }, undefined, { inputVideoSecondsMeasured: true });
    expect(s20).toMatchObject({
      key: "seedance2_video_std_720p_per_sec_video", unitCount: 10, basisNote: "5s in + 5s out, est. metadata",
    });
    expect(s20?.totalUsd).toBeCloseTo(1.8);
    expect(estimateFromUsdCatalog(prices, units, m, {
      model_version: "standard", resolution: "720p", duration: 5, video_urls: ["https://example.test/v.mp4"], input_video_duration: 2,
    }, undefined, { inputVideoSecondsMeasured: true })?.totalUsd).toBeCloseTo(1.26);

    // Seedance 2.5 & 2.5 Flash: input billed as max(input, ceil(2/3 * output)) + output.
    const s25Short = estimateFromUsdCatalog(prices, units, m, {
      model_version: "2.5", resolution: "720p", duration: 5, video_urls: ["https://example.test/v.mp4"], input_video_duration: 2,
    }, undefined, { inputVideoSecondsMeasured: true });
    expect(s25Short).toMatchObject({
      key: "seedance25_video_720p_per_sec_video", unitCount: 9, basisNote: "2s in → 4s min + 5s out, est. metadata",
    });
    expect(s25Short?.totalUsd).toBeCloseTo(1.8);
    expect(estimateFromUsdCatalog(prices, units, m, {
      model_version: "2.5", resolution: "720p", duration: 6, video_urls: ["https://example.test/v.mp4"], input_video_duration: 4,
    }, undefined, { inputVideoSecondsMeasured: true })).toMatchObject({
      key: "seedance25_video_720p_per_sec_video", unitCount: 10, totalUsd: 2,
    });
    expect(estimateFromUsdCatalog(prices, units, m, {
      model_version: "2.5-flash", resolution: "720p", duration: 5, video_urls: ["https://example.test/v.mp4"], input_video_duration: 5,
    }, undefined, { inputVideoSecondsMeasured: true })?.totalUsd).toBeCloseTo(1.3);

    // Audio references and Seedance 2.5 edit (duration: -1) stay fail-closed.
    expect(estimateFromUsdCatalog(prices, units, m, {
      model_version: "2.5", resolution: "720p", duration: 5, video_urls: ["https://example.test/v.mp4"], audio_urls: ["https://example.test/a.mp3"], input_video_duration: 5,
    }, undefined, { inputVideoSecondsMeasured: true })).toBeNull();
    expect(estimateFromUsdCatalog(prices, units, m, {
      model_version: "2.5", omni_reference_task_type: "edit", resolution: "720p", duration: -1, video_urls: ["https://example.test/v.mp4"], input_video_duration: 5,
    }, undefined, { inputVideoSecondsMeasured: true })).toBeNull();
  });

  it("prices Kling 2.6 and 3.0 motion-control from probed input duration with 0.3s tolerance", () => {
    const prices = {
      kling30_motion_control_std_per_second: 0.11,
      kling30_motion_control_pro_per_second: 0.14,
      kling26_motion_control_std_per_second: 0.1,
      kling26_motion_control_pro_per_second: 0.14,
    };
    const units = Object.fromEntries(Object.keys(prices).map((k) => [k, "per_second"]));
    const m3 = { id: "kling-3.0", endpoint: "/v1/klingVideo/start" };
    const m26 = { id: "kling-2.6", endpoint: "/v1/klingVideo/start" };

    expect(estimateFromUsdCatalog(prices, units, m3, {
      version: "3.0", mode: "motion-control", quality_mode: "std", video_url: "https://example.test/m.mp4",
    })).toBeNull();
    expect(estimateFromUsdCatalog(prices, units, m3, {
      version: "3.0", mode: "motion-control", quality_mode: "std", video_url: "https://example.test/m.mp4",
    }, undefined, { inputVideoSecondsMeasured: true, inputVideoSeconds: 5.3 })).toMatchObject({
      key: "kling30_motion_control_std_per_second", unitCount: 5, basisNote: "input 5.3s → 5s billed, est. metadata",
    });
    expect(estimateFromUsdCatalog(prices, units, m3, {
      version: "3.0", mode: "motion-control", quality_mode: "pro", video_url: "https://example.test/m.mp4",
    }, undefined, { inputVideoSecondsMeasured: true, inputVideoSeconds: 5.31 })?.totalUsd).toBeCloseTo(0.84);
    expect(estimateFromUsdCatalog(prices, units, m26, {
      version: "2.6", mode: "motion-control", quality_mode: "std", video_url: "https://example.test/m.mp4",
    }, undefined, { inputVideoSecondsMeasured: true, inputVideoSeconds: 8 })?.totalUsd).toBeCloseTo(0.8);
    expect(estimateFromUsdCatalog(prices, units, m3, {
      version: "3.0", mode: "motion-control", quality_mode: "4k", video_url: "https://example.test/m.mp4",
    }, undefined, { inputVideoSecondsMeasured: true, inputVideoSeconds: 5 })).toBeNull();
    // Live runs confirm sound: true bills the same motion-control rate (no surcharge):
    // Kling 2.6 Pro sound ON (5s) = $0.70, Kling 3.0 Standard sound ON (5s) = $0.55.
    expect(estimateFromUsdCatalog(prices, units, m26, {
      version: "2.6", mode: "motion-control", quality_mode: "pro", sound: true, video_url: "https://example.test/m.mp4",
    }, undefined, { inputVideoSecondsMeasured: true, inputVideoSeconds: 5 })?.totalUsd).toBeCloseTo(0.7);
    expect(estimateFromUsdCatalog(prices, units, m3, {
      version: "3.0", mode: "motion-control", quality_mode: "std", sound: true, video_url: "https://example.test/m.mp4",
    }, undefined, { inputVideoSecondsMeasured: true, inputVideoSeconds: 5 })?.totalUsd).toBeCloseTo(0.55);
    expect(estimateFromUsdCatalog(prices, units, m3, {
      version: "3.0", mode: "motion-control", quality_mode: "pro", sound: true, video_url: "https://example.test/m.mp4",
    }, undefined, { inputVideoSecondsMeasured: true, inputVideoSeconds: 5 })?.totalUsd).toBeCloseTo(0.7);
  });

  it("prices Wan 2.6 Reference and Wan 2.7 Reference video inputs when metadata is measured with 5s input cap", () => {
    const prices = {
      wan26_r2v_flash_720p_audio_per_sec: 0.04,
      wan27_image2video_720p_per_sec: 0.08,
    };
    const units = {
      wan26_r2v_flash_720p_audio_per_sec: "per_second",
      wan27_image2video_720p_per_sec: "per_second",
    };
    const w26 = { id: "wan-2.6-r2v", endpoint: "/v1/userWan26R2V/start" };
    const w27 = { id: "wan-2.7", endpoint: "/v1/userWan25/start" };

    expect(estimateFromUsdCatalog(prices, units, w26, {
      model: "wan2.6-r2v-flash", reference_durations: [0, 2.5], duration: "5", resolution: "720p", audio: true,
    }, undefined, { inputVideoSecondsMeasured: true })).toMatchObject({
      key: "wan26_r2v_flash_720p_audio_per_sec", unitCount: 7.5, basisNote: "2.5s in + 5s out, est. metadata",
    });
    expect(estimateFromUsdCatalog(prices, units, w26, {
      model: "wan2.6-r2v-flash", reference_durations: [3, 3], duration: "5", resolution: "720p", audio: true,
    }, undefined, { inputVideoSecondsMeasured: true })).toMatchObject({
      key: "wan26_r2v_flash_720p_audio_per_sec", unitCount: 10, basisNote: "5s in (5s cap) + 5s out, est. metadata",
    });

    expect(estimateFromUsdCatalog(prices, units, w27, {
      model: "wan2.7-i2v", task_type: "reference_image", resolution: "720p", duration: "5",
      reference_media: [{ type: "reference_video", url: "https://example.test/v.mp4", duration: 4 }],
    }, undefined, { inputVideoSecondsMeasured: true })?.totalUsd).toBeCloseTo(0.72);
    expect(estimateFromUsdCatalog(prices, units, w27, {
      model: "wan2.7-i2v", task_type: "reference_image", resolution: "720p", duration: "5",
      reference_media: [{ type: "reference_video", url: "https://example.test/v.mp4", duration: 12 }],
    }, undefined, { inputVideoSecondsMeasured: true })).toMatchObject({
      key: "wan27_image2video_720p_per_sec", unitCount: 10, basisNote: "5s in (5s cap) + 5s out, est. metadata",
    });
  });

  it("does not match a Nano Banana base rate when Google Search adds a separate feature", () => {
    const result = estimateFromUsdCatalog(
      { nano_banana_2_2k: 0.08, nano_banana_google_search: 0.05 },
      { nano_banana_2_2k: "per_use", nano_banana_google_search: "per_use" },
      { id: "nano-banana", endpoint: "/v1/userNanoBanana/start" },
      { model: "nano-banana-2", image_size: "2K", google_search: true },
    );
    expect(result).toBeNull();
  });

  it("does not omit Seedream reference and layer-decomposition charges", () => {
    const prices = { text2image_seedream_5_5_standard: 0.1, text2image_seedream_5_pro_2k: 0.11 };
    const units = { text2image_seedream_5_5_standard: "per_use", text2image_seedream_5_pro_2k: "per_use" };
    const model = { id: "seedream", endpoint: "/v1/userText2Image/start" };
    expect(estimateFromUsdCatalog(prices, units, model, {
      model_type: "seedream", model_version: "5.5", resolution: "1K", input_images: ["https://example.test/ref.png"],
    })).toBeNull();
    expect(estimateFromUsdCatalog(prices, units, model, {
      model_type: "seedream", model_version: "5.0-pro", resolution: "2K", input_images: ["a", "b"],
    })).toBeNull();
    expect(estimateFromUsdCatalog(prices, units, model, {
      model_type: "seedream", model_version: "5.5", resolution: "2K", layer_decomposition_options: { max_images: 5 },
    })).toBeNull();
  });

  it("prices Nano Banana layer decomposition as the per-image row × requested layers", () => {
    // Live run evidence: 3 layers at 1K charged $0.30 = 3 × nano_banana_3_1k; the field hint
    // documents that the requested layer count is what Cheap.dev bills.
    const prices = { nano_banana_3_1k: 0.1, nano_banana_3_8k: 0.45 };
    const units = { nano_banana_3_1k: "per_use", nano_banana_3_8k: "per_use" };
    const mdl = { id: "nano-banana", name: "Nano Banana", endpoint: "/v1/userNanoBanana/start" };
    expect(estimateFromUsdCatalog(prices, units, mdl, { model: "nano-banana-3-layer-decomposition", image_size: "1K", num_layers: 3 }))
      .toMatchObject({ key: "nano_banana_3_1k", unit: "per_use", unitCount: 3, totalUsd: 0.3 });
    expect(estimateFromUsdCatalog(prices, units, mdl, { model: "nano-banana-3-layer-decomposition", image_size: "8K", num_layers: 6 }))
      .toMatchObject({ key: "nano_banana_3_8k", unitCount: 6, totalUsd: 2.7 });
    // No layer count → no invented multiplier.
    expect(estimateFromUsdCatalog(prices, units, mdl, { model: "nano-banana-3-layer-decomposition", image_size: "1K" })).toBeNull();
  });

  it("joins Nano Banana 3 to the exact resolution feature key", () => {
    const result = estimateFromUsdCatalog(
      { nano_banana_3_1k: 0.1, nano_banana_3_2k: 0.15, nano_banana_3_4k: 0.25, nano_banana_3_8k: 0.45 },
      { nano_banana_3_1k: "per_use", nano_banana_3_2k: "per_use", nano_banana_3_4k: "per_use", nano_banana_3_8k: "per_use" },
      { id: "nano-banana", name: "Nano Banana", endpoint: "/v1/userNanoBanana/start" },
      { model: "nano-banana-3", image_size: "4K" },
    );
    expect(result).toMatchObject({ key: "nano_banana_3_4k", unitUsd: 0.25, unit: "per_use" });
  });

  it("prices ThinkSound only from its exact per-output feature", () => {
    const result = estimateFromUsdCatalog(
      { thinksound: 0.1, suno_generate: 0.08 },
      { thinksound: "per_output", suno_generate: "per_use" },
      { id: "think-sound", name: "ThinkSound", endpoint: "/v1/thinkSound/start" },
      { video_url: "https://example.test/source.mp4", caption: "Rain" },
    );
    expect(result).toMatchObject({ key: "thinksound", unitUsd: 0.1, unit: "per_output", totalUsd: 0.1 });
  });

  it("does not guess when several catalog prices match equally well", () => {
    const result = estimateFromUsdCatalog(
      { kling_4_0_a: 0.04, kling_4_0_b: 0.05 },
      { kling_4_0_a: "per_use", kling_4_0_b: "per_use" },
      { id: "kling-4.0", name: "Kling 4.0", endpoint: "/v1/klingVideo/start" },
      {},
    );
    expect(result).toBeNull();
  });

  it("rejects credit-only data and unknown billing units", () => {
    const result = estimateFromUsdCatalog(
      { kling_4_0: 25 },
      { kling_4_0: "credits" },
      { id: "kling-4.0", name: "Kling 4.0", endpoint: "/v1/klingVideo/start" },
      {},
    );
    expect(result).toBeNull();
  });

  it("prices Wan 3.0 and Wan 3.0 Prime across 480P/720P/1080P and skips intelligent duration or reference videos", () => {
    const prices = {
      wan30_video_480p_per_sec: 0.04,
      wan30_video_720p_per_sec: 0.07,
      wan30_video_1080p_per_sec: 0.13,
      wan30_video_prime_480p_per_sec: 0.06,
      wan30_video_prime_720p_per_sec: 0.11,
      wan30_video_prime_1080p_per_sec: 0.21,
    };
    const units = Object.fromEntries(Object.keys(prices).map((k) => [k, "per_second"]));
    const m = { id: "wan-3.0", name: "Wan 3.0", endpoint: "/v1/userWan30/start" };

    expect(estimateFromUsdCatalog(prices, units, m, { model: "wan3.0-video", mode: "text-to-video", parameters: { resolution: "480P", duration: 5 } }))
      .toMatchObject({ key: "wan30_video_480p_per_sec", unitCount: 5, totalUsd: 0.2 });
    expect(estimateFromUsdCatalog(prices, units, m, { model: "wan3.0-video", mode: "first-frame", parameters: { resolution: "720P", duration: 5 } })?.totalUsd)
      .toBeCloseTo(0.35);
    expect(estimateFromUsdCatalog(prices, units, m, { model: "wan3.0-video", mode: "reference", input: { media: [{ type: "reference_image", url: "https://example.test/i.png" }, { type: "reference_audio", url: "https://example.test/a.mp3" }] }, parameters: { resolution: "1080P", duration: 5 } }))
      .toMatchObject({ key: "wan30_video_1080p_per_sec", unitCount: 5, totalUsd: 0.65 });
    expect(estimateFromUsdCatalog(prices, units, m, { model: "wan3.0-video-prime", mode: "text-to-video", parameters: { resolution: "480P", duration: 5 } })?.totalUsd)
      .toBeCloseTo(0.3);
    expect(estimateFromUsdCatalog(prices, units, m, { model: "wan3.0-video-prime", mode: "first-last-frames", parameters: { resolution: "720P", duration: 5 } })?.totalUsd)
      .toBeCloseTo(0.55);
    expect(estimateFromUsdCatalog(prices, units, m, { model: "wan3.0-video-prime", mode: "reference", input: { media: [{ type: "reference_image", url: "https://example.test/i.png" }] }, parameters: { resolution: "1080P", duration: 5 } })?.totalUsd)
      .toBeCloseTo(1.05);

    expect(estimateFromUsdCatalog(prices, units, m, { model: "wan3.0-video", mode: "text-to-video", parameters: { resolution: "1080P", duration: -1 } })).toBeNull();
    // Unmeasured reference video duration must stay fail-closed (never trust synthetic 5s preview duration).
    expect(estimateFromUsdCatalog(prices, units, m, { model: "wan3.0-video-prime", mode: "reference", input: { media: [{ type: "reference_video", url: "https://example.test/v.mp4", duration: 5 }] }, parameters: { resolution: "1080P", duration: 5 } })).toBeNull();
    // Live run confirmation: Wan 3.0 Standard 480P, 5s out + 5.17s ref video -> $0.40 (5s cap + 5s out @ $0.04/s).
    expect(estimateFromUsdCatalog(prices, units, m, {
      model: "wan3.0-video", mode: "reference",
      input: { media: [{ type: "reference_image", url: "https://example.test/i.png" }, { type: "reference_video", url: "https://example.test/v.mp4", duration: 5.17 }] },
      parameters: { resolution: "480P", duration: 5 },
    }, undefined, { inputVideoSecondsMeasured: true })).toMatchObject({
      key: "wan30_video_480p_per_sec", unitCount: 10, totalUsd: 0.4, basisNote: "5s in (5s cap) + 5s out, est. metadata",
    });
    expect(estimateFromUsdCatalog(prices, units, m, {
      model: "wan3.0-video-prime", mode: "reference",
      input: { media: [{ type: "reference_video", url: "https://example.test/v.mp4", duration: 4 }] },
      parameters: { resolution: "1080P", duration: 5 },
    }, undefined, { inputVideoSecondsMeasured: true })?.totalUsd).toBeCloseTo(1.89);
    expect(estimateFromUsdCatalog(prices, units, m, {
      model: "wan3.0-video", mode: "reference",
      input: { media: [{ type: "reference_video", url: "https://example.test/v.mp4", duration: 10 }] },
      parameters: { resolution: "1080P", duration: 5 },
    }, undefined, { inputVideoSecondsMeasured: true })?.totalUsd).toBeCloseTo(1.3);
    expect(estimateFromUsdCatalog(prices, units, m, {
      model: "wan3.0-video", mode: "reference",
      input: { media: [{ type: "reference_video", url: "https://example.test/v.mp4", duration: 5 }] },
      parameters: { resolution: "1080P", duration: -1 },
    }, undefined, { inputVideoSecondsMeasured: true })).toBeNull();
  });

  it("prices HappyHorse 1.0 and 1.1 across t2v/i2v/r2v and fails closed on 1.0 480P and video-edit", () => {
    const prices = {
      happyhorse_video_480p_per_sec: 0.18,
      happyhorse_video_720p_per_sec: 0.09,
      happyhorse_video_1080p_per_sec: 0.24,
    };
    const units = Object.fromEntries(Object.keys(prices).map((k) => [k, "per_second"]));
    const m = { id: "happyhorse", name: "HappyHorse", endpoint: "/v1/userHappyhorseVideo/start" };

    for (const mode of ["t2v", "i2v", "r2v"]) {
      const r480 = estimateFromUsdCatalog(prices, units, m, { mode, model_version: "1.1", resolution: "480P", duration: 5 });
      expect(r480).toMatchObject({ key: "happyhorse_video_480p_per_sec", unitUsd: 0.18, unitCount: 5 });
      expect(r480?.totalUsd).toBeCloseTo(0.9);
      const r720 = estimateFromUsdCatalog(prices, units, m, { mode, model_version: "1.1", resolution: "720P", duration: 5 });
      expect(r720).toMatchObject({ key: "happyhorse_video_720p_per_sec", unitUsd: 0.09, unitCount: 5 });
      expect(r720?.totalUsd).toBeCloseTo(0.45);
      const r1080 = estimateFromUsdCatalog(prices, units, m, { mode, model_version: "1.1", resolution: "1080P", duration: 5 });
      expect(r1080).toMatchObject({ key: "happyhorse_video_1080p_per_sec", unitUsd: 0.24, unitCount: 5 });
      expect(r1080?.totalUsd).toBeCloseTo(1.2);
      const r10_720 = estimateFromUsdCatalog(prices, units, m, { mode, model_version: "1.0", resolution: "720P", duration: 5 });
      expect(r10_720).toMatchObject({ key: "happyhorse_video_720p_per_sec", unitUsd: 0.09, unitCount: 5 });
      expect(r10_720?.totalUsd).toBeCloseTo(0.45);
      const r10_1080 = estimateFromUsdCatalog(prices, units, m, { mode, model_version: "1.0", resolution: "1080P", duration: 5 });
      expect(r10_1080).toMatchObject({ key: "happyhorse_video_1080p_per_sec", unitUsd: 0.24, unitCount: 5 });
      expect(r10_1080?.totalUsd).toBeCloseTo(1.2);
      expect(estimateFromUsdCatalog(prices, units, m, { mode, model_version: "1.0", resolution: "480P", duration: 5 })).toBeNull();
    }

    expect(estimateFromUsdCatalog(prices, units, m, { mode: "video-edit", model_version: "1.0", resolution: "720P", input_video_seconds: 5 })).toBeNull();
    expect(estimateFromUsdCatalog(prices, units, m, { mode: "video-edit", model_version: "1.0", resolution: "1080P", duration: 5 })).toBeNull();
    expect(estimateFromUsdCatalog(prices, units, m, { mode: "video-edit", model_version: "1.0", resolution: "480P", input_video_seconds: 5 }, undefined, { inputVideoSecondsMeasured: true })).toBeNull();
    const edit720 = estimateFromUsdCatalog(prices, units, m, { mode: "video-edit", model_version: "1.0", resolution: "720P", input_video_seconds: 8.5 }, undefined, { inputVideoSecondsMeasured: true });
    expect(edit720).toMatchObject({ key: "happyhorse_video_720p_per_sec", unitUsd: 0.09, unitCount: 8.5, basisNote: "input video, est. metadata" });
    expect(edit720?.totalUsd).toBeCloseTo(0.765);
    expect(estimateFromUsdCatalog(prices, units, m, { mode: "t2v", model_version: "2.0", resolution: "720P", duration: 5 })).toBeNull();
  });

  it("maps Hailuo 2.3 standard tier to Cheap.dev's std catalog keys and fails closed on invalid combos", () => {
    const prices = {
      hailuo_video_std_768p_6s: 0.18,
      hailuo_video_std_768p_10s: 0.28,
      hailuo_video_std_1080p_6s: 0.28,
      hailuo_video_pro_768p_6s: 0.25,
      hailuo_video_pro_768p_10s: 0.5,
      hailuo_video_pro_1080p_6s: 0.45,
    };
    const units = Object.fromEntries(Object.keys(prices).map((k) => [k, "per_output"]));
    const m = { id: "hailuo-2.3", name: "Hailuo 2.3", endpoint: "/v1/hailuoVideo/start" };

    expect(estimateFromUsdCatalog(prices, units, m, { model: "standard", duration: "6", resolution: "768P" }))
      .toMatchObject({ key: "hailuo_video_std_768p_6s", unitUsd: 0.18, unitCount: 1, totalUsd: 0.18 });
    expect(estimateFromUsdCatalog(prices, units, m, { model: "standard", duration: "10", resolution: "768P" }))
      .toMatchObject({ key: "hailuo_video_std_768p_10s", unitUsd: 0.28, unitCount: 1, totalUsd: 0.28 });
    expect(estimateFromUsdCatalog(prices, units, m, { model: "standard", duration: "6", resolution: "1080P" }))
      .toMatchObject({ key: "hailuo_video_std_1080p_6s", unitUsd: 0.28, unitCount: 1, totalUsd: 0.28 });
    expect(estimateFromUsdCatalog(prices, units, m, { model: "pro", duration: "6", resolution: "768P" }))
      .toMatchObject({ key: "hailuo_video_pro_768p_6s", unitUsd: 0.25, unitCount: 1, totalUsd: 0.25 });
    expect(estimateFromUsdCatalog(prices, units, m, { model: "pro", duration: "10", resolution: "768P" }))
      .toMatchObject({ key: "hailuo_video_pro_768p_10s", unitUsd: 0.5, unitCount: 1, totalUsd: 0.5 });
    expect(estimateFromUsdCatalog(prices, units, m, { model: "pro", duration: "6", resolution: "1080P" }))
      .toMatchObject({ key: "hailuo_video_pro_1080p_6s", unitUsd: 0.45, unitCount: 1, totalUsd: 0.45 });

    expect(estimateFromUsdCatalog(prices, units, m, { model: "standard", duration: "10", resolution: "1080P" })).toBeNull();
    expect(estimateFromUsdCatalog(prices, units, m, { model: "pro", duration: "10", resolution: "1080P" })).toBeNull();
    expect(estimateFromUsdCatalog(prices, units, m, { model: "std", duration: "6", resolution: "768P" })).toBeNull();
    expect(estimateFromUsdCatalog(prices, units, m, { model: "standard", duration: "8", resolution: "768P" })).toBeNull();
    expect(estimateFromUsdCatalog(prices, units, m, { model: "unknown", duration: "6", resolution: "768P" })).toBeNull();
  });

  it("formats currency without rounding away small USD prices", () => {
    expect(formatUsd(0.0045)).toBe("$0.0045");
    expect(formatUsd(1.2)).toBe("$1.20");
  });

  it("prices Qwen 3.0 Pro from a resolution tier or from the request's pixel size", () => {
    const prices = {
      qwen2_image: 0.02,
      qwen2_image_pro: 0.04,
      qwen3_image: 0.03,
      qwen3_image_pro_1k: 0.05,
      qwen3_image_pro_2k: 0.09,
    };
    const units = Object.fromEntries(Object.keys(prices).map((k) => [k, "per_use"]));
    const qwen = { id: "qwen-image", name: "Qwen Image", endpoint: "/v1/userQwen2Image/start" };

    // Catalog estimates built from params carry `resolution`.
    expect(estimateFromUsdCatalog(prices, units, qwen, { model: "qwen-image-3.0-pro", resolution: "1K" }))
      .toMatchObject({ key: "qwen3_image_pro_1k", totalUsd: 0.05 });
    expect(estimateFromUsdCatalog(prices, units, qwen, { model: "qwen-image-3.0-pro", resolution: "2K" }))
      .toMatchObject({ key: "qwen3_image_pro_2k", totalUsd: 0.09 });
    // The live request body carries the pixel size instead.
    expect(estimateFromUsdCatalog(prices, units, qwen, { model: "qwen-image-3.0-pro", size: "2048*1152" }))
      .toMatchObject({ key: "qwen3_image_pro_2k" });
    expect(estimateFromUsdCatalog(prices, units, qwen, { model: "qwen-image-3.0-pro", size: "1328*880" }))
      .toMatchObject({ key: "qwen3_image_pro_1k" });
    // Flat rows ignore the tier, and an unknown size never matches a tier row.
    expect(estimateFromUsdCatalog(prices, units, qwen, { model: "qwen-image-3.0", size: "2048*2048" }))
      .toMatchObject({ key: "qwen3_image" });
    expect(estimateFromUsdCatalog(prices, units, qwen, { model: "qwen-image-2.0-pro" }))
      .toMatchObject({ key: "qwen2_image_pro" });
    expect(estimateFromUsdCatalog(prices, units, qwen, { model: "qwen-image-3.0-pro", size: "9999*9999" })).toBeNull();
    expect(estimateFromUsdCatalog(prices, units, qwen, { model: "qwen-image-3.0-pro" })).toBeNull();
  });

  it("maps Seedream 4.5 / 5.0 to the published base row and keeps the Pro tiers exact", () => {
    const prices = {
      text2image_seedream: 0.05,
      text2image_seedream_5_5_standard: 0.1,
      text2image_seedream_5_5_2k: 0.18,
      text2image_seedream_5_pro_1k: 0.06,
      text2image_seedream_5_pro_2k: 0.11,
    };
    const units = Object.fromEntries(Object.keys(prices).map((k) => [k, "per_use"]));
    const seedream = { id: "seedream", name: "Seedream", endpoint: "/v1/userText2Image/start" };

    expect(estimateFromUsdCatalog(prices, units, seedream, { model_type: "seedream", model_version: "4.5", resolution: "auto" }))
      .toMatchObject({ key: "text2image_seedream", totalUsd: 0.05 });
    expect(estimateFromUsdCatalog(prices, units, seedream, { model_type: "seedream", model_version: "5.0", resolution: "4K" }))
      .toMatchObject({ key: "text2image_seedream" });
    expect(estimateFromUsdCatalog(prices, units, seedream, { model_type: "seedream", model_version: "5.0-pro", resolution: "1K" }))
      .toMatchObject({ key: "text2image_seedream_5_pro_1k", totalUsd: 0.06 });
    expect(estimateFromUsdCatalog(prices, units, seedream, { model_type: "seedream", model_version: "5.0-pro", resolution: "2K" }))
      .toMatchObject({ key: "text2image_seedream_5_pro_2k" });
    expect(estimateFromUsdCatalog(prices, units, seedream, { model_type: "seedream", model_version: "5.5", resolution: "1.5K" }))
      .toMatchObject({ key: "text2image_seedream_5_5_standard" });
    // No published row exists outside those tiers, so they stay unpriced instead of borrowing one.
    expect(estimateFromUsdCatalog(prices, units, seedream, { model_type: "seedream", model_version: "5.0-pro", resolution: "4K" })).toBeNull();
    expect(estimateFromUsdCatalog(prices, units, seedream, { model_type: "seedream", model_version: "5.5", resolution: "4K" })).toBeNull();
  });

  it("prices only the published GPT Economy and Flux rows", () => {
    const prices = {
      gpt_image_2_6_economy_1k: 0.15,
      gpt_image_2_6_sunburst_1k: 0.2,
      gpt_image_2_6_sunburst_2k: 0.4,
      flux2_1k: 0.03,
      flux2_2k: 0.04,
    };
    const units = Object.fromEntries(Object.keys(prices).map((k) => [k, "per_use"]));
    const gpt = { id: "gpt-image", name: "GPT Image", endpoint: "/v1/userGptImage/start" };
    const flux = { id: "flux", name: "Flux", endpoint: "/v1/userFlux2/start" };

    expect(estimateFromUsdCatalog(prices, units, gpt, { model: "gpt-image-2.6-economy", resolution: "1K" }))
      .toMatchObject({ key: "gpt_image_2_6_economy_1k", totalUsd: 0.15 });
    expect(estimateFromUsdCatalog(prices, units, gpt, { model: "gpt-image-2.6-sunburst", resolution: "2K" }))
      .toMatchObject({ key: "gpt_image_2_6_sunburst_2k" });
    // Economy has no 2K / 4K row in the catalog, and Klein has no row at all.
    expect(estimateFromUsdCatalog(prices, units, gpt, { model: "gpt-image-2.6-economy", resolution: "2K" })).toBeNull();
    expect(estimateFromUsdCatalog(prices, units, flux, { model: "flux-2-pro", resolution: "1K" }))
      .toMatchObject({ key: "flux2_1k", totalUsd: 0.03 });
    expect(estimateFromUsdCatalog(prices, units, flux, { model: "flux-2-pro", resolution: "2K" }))
      .toMatchObject({ key: "flux2_2k" });
    expect(estimateFromUsdCatalog(prices, units, flux, { model: "flux-2-pro", resolution: "4K" })).toBeNull();
    // Flux 3 Klein has no published row — it prices through the observed-charge table below,
    // not through flux2_* keys.
    expect(estimateFromUsdCatalog(prices, units, flux, { model: "flux-3-klein", resolution: "1K" }))
      .toMatchObject({ key: "flux3_klein_1k", totalUsd: 0.06, source: "observed" });
  });

  it("prices Grok Imagine Image and Flux 3 Klein from their observed gateway charges", () => {
    const grok = { id: "grok-image", name: "Grok Imagine Image", endpoint: "/v1/userGrokImage/start" };
    const flux = { id: "flux", name: "Flux", endpoint: "/v1/userFlux2/start" };

    // Both models are absent from the live catalog export entirely — an empty table still
    // yields the $0.06 per-image charge recorded from completed runs.
    const g = estimateFromUsdCatalog({}, {}, grok, { input_images: [], aspect_ratio: "1:1" });
    expect(g).toMatchObject({ key: "grok_imagine_image", totalUsd: 0.06, unit: "per_use", unitCount: 1, source: "observed" });
    expect(usdEstimateBasis(g!)).toBe("$0.06 / use × 1 use · observed gateway charge");

    for (const res of ["1K", "2K", "4K"]) {
      expect(estimateFromUsdCatalog({}, {}, flux, { model: "flux-3-klein", resolution: res }))
        .toMatchObject({ key: `flux3_klein_${res.toLowerCase()}`, totalUsd: 0.06, source: "observed" });
    }

    // A published catalog row always wins over the observed charge.
    const published = estimateFromUsdCatalog(
      { flux3_klein_1k: 0.09 },
      { flux3_klein_1k: "per_use" },
      flux,
      { model: "flux-3-klein", resolution: "1K" },
    );
    expect(published).toMatchObject({ totalUsd: 0.09 });
    expect(published?.source).toBeUndefined();
    expect(usdEstimateBasis(published!)).toMatch(/· live catalog$/);

    // The observed table never leaks into other models: Flux 2 Pro without its rows stays unpriced.
    expect(estimateFromUsdCatalog({}, {}, flux, { model: "flux-2-pro", resolution: "1K" })).toBeNull();
  });
});
