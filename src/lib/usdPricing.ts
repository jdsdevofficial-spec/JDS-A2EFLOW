export type UsdBillingUnit =
  | "per_image"
  | "per_output"
  | "per_use"
  | "per_request"
  | "per_generation"
  | "per_video"
  | "per_second"
  | "per_minute";

export interface UsdCatalogEstimate {
  totalUsd: number;
  unitUsd: number;
  unit: UsdBillingUnit;
  unitCount: number;
  key: string;
  basisNote?: string;
}

export interface UsdEstimateOptions {
  /** True only when input video duration(s) came from real media metadata (never preview's 5s stand-in). */
  inputVideoSecondsMeasured?: boolean;
  /** Probed input video duration in seconds for routes whose request body omits duration (e.g. Kling motion-control). */
  inputVideoSeconds?: number;
}

/**
 * Compatible task responses report legacy coins in cents (e.g. A2E Video's $0.03/s × 5s =
 * 15 coins = $0.15): 100 coins = $1 USD. This converts reported charges only; estimates still
 * come from the live USD catalog below.
 */
export const GATEWAY_COINS_PER_USD = 100;
export const gatewayCoinsToUsd = (coins: number): number => coins / GATEWAY_COINS_PER_USD;

const slug = (value: unknown) => String(value ?? "").toLowerCase()
  .replace(/([a-z])([0-9])/g, "$1_$2")
  .replace(/([0-9])([a-z])/g, "$1_$2")
  .replace(/[^a-z0-9]+/g, "_")
  .replace(/^_+|_+$/g, "");

const n = (value: unknown): number | undefined => {
  const valueNumber = typeof value === "number" ? value : Number(value);
  return Number.isFinite(valueNumber) && valueNumber >= 0 ? valueNumber : undefined;
};

const countOf = (body: Record<string, any>) => Math.max(1, Math.min(99, Math.round(n(body.number_of_images ?? body.max_images ?? body.n) ?? 1)));
const durationOf = (body: Record<string, any>) => n(body.duration ?? body.parameters?.duration ?? body.video_time ?? body.video_time_ext ?? body.audio_duration);

const UNIT_ALIASES: Record<string, UsdBillingUnit> = {
  per_image: "per_image", image: "per_image", per_output: "per_output", output: "per_output",
  per_use: "per_use", use: "per_use", per_request: "per_request", request: "per_request",
  per_generation: "per_generation", generation: "per_generation", per_video: "per_video", video: "per_video",
  per_second: "per_second", per_sec: "per_second", second: "per_second", sec: "per_second",
  per_second_factor: "per_second", second_factor: "per_second",
  per_minute: "per_minute", per_min: "per_minute", minute: "per_minute", min: "per_minute",
};

function unitOf(raw: unknown): UsdBillingUnit | null {
  const normalized = slug(raw).replace(/^per_/, "per_");
  return UNIT_ALIASES[normalized] ?? null;
}

const round2 = (v: number) => Math.round(v * 100) / 100;
const measuredSeconds = (value: unknown): number | null => {
  const num = typeof value === "number" ? value : NaN;
  return Number.isFinite(num) && num > 0 ? num : null;
};

const token = (value: unknown) => String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
const resolutionOf = (body: Record<string, any>) => token(body.image_size ?? body.resolution ?? body.parameters?.resolution ?? body.quality_mode ?? body.mediakit_resolution);

/**
 * Exact operation + request-variant joins to Cheap.dev's public feature keys. The key names and
 * conditions are reconciled against the supplied OpenAPI and pricing export. Unknown or composite
 * cases return null instead of falling back to a fuzzy family-name match.
 */
function exactCatalogKey(endpoint: string, body: Record<string, any>, opts?: UsdEstimateOptions): string | null {
  const res = resolutionOf(body);
  const duration = String(body.duration ?? body.video_time ?? body.video_time_ext ?? "");
  const model = String(body.model ?? body.model_version ?? body.model_type ?? "");
  const withInput = Boolean(
    (Array.isArray(body.input_images) && body.input_images.length) || body.image_url || body.first_frame_url ||
    body.last_frame_url || body.reference_image_urls?.length || body.reference_video_urls?.length ||
    body.keyframes?.length,
  );

  if (endpoint === "/v1/thinkSound/start") return "thinksound";
  if (endpoint === "/v1/userNanoBanana/start") {
    const size = String(body.image_size ?? "").trim().toLowerCase();
    // Search is a separate catalog charge and cannot safely be combined with the base row here.
    if (body.google_search) return null;
    if (model === "nano-banana-3" && ["1k", "2k", "4k", "8k"].includes(size)) return `nano_banana_3_${size}`;
    if (model === "nano-banana-2-1" && ["1k", "2k", "4k"].includes(size)) return `nano_banana_2_1_${size}`;
    if (model === "nano-banana-2" && ["1k", "2k", "4k"].includes(size)) return `nano_banana_2_${size}`;
    if (model === "nano-banana-pro" && ["1k", "2k", "4k"].includes(size)) return `nano_banana_pro_${size}`;
    if (model === "nano-banana-2-lite") return "nano_banana_flash_lite_1k";
    if (model === "nano-banana") return "nano_banana";
    // No distinct feature key for the layer-decomposition operation.
    return null;
  }
  if (endpoint === "/v1/userText2Image/start") {
    if (body.model_type === "a2e-v3") return ({ "1080p": "text2image_a2e_v3_1080p", "2k": "text2image_a2e_v3_2k", "4k": "text2image_a2e_v3_4k" } as Record<string, string>)[res] ?? null;
    // Cheap.dev publishes no separate text2image_a2e_v2_* rows; live A2E v2 runs share the base text2image_a2e_* tier keys.
    if (body.model_type === "a2e" || body.model_type === "a2e-v2") return ({ "1k": "text2image_a2e_1k", "1080p": "text2image_a2e_1080p", "2k": "text2image_a2e_2k" } as Record<string, string>)[res] ?? null;
    if (body.model_type === "zimage") return "text2image_zimage";
    if (body.model_type === "seedream") {
      const inputs = Array.isArray(body.input_images) ? body.input_images.length : 0;
      if (body.layer_decomposition_options) return null; // Layer billing uses a max-layer bound, not the normal per-use row.
      if (body.model_version === "5.0-pro") {
        if (inputs > 1) return null; // Extra references have a separate per-reference catalog row.
        return ({ "1k": "text2image_seedream_5_pro_1k", "2k": "text2image_seedream_5_pro_2k" } as Record<string, string>)[res] ?? null;
      }
      if (body.model_version === "5.5") {
        if (inputs) return null; // The input-image surcharge is a separate catalog feature.
        return res === "2k" ? "text2image_seedream_5_5_2k" : ["1k", "1.5k"].includes(res) ? "text2image_seedream_5_5_standard" : null;
      }
    }
    return null;
  }
  if (endpoint === "/v1/userGptImage/start") {
    if (model === "gpt-image-1.5") return body.quality === "high" ? "gpt_image_high" : body.quality === "medium" ? "gpt_image_medium" : null;
    const version = model.match(/^gpt-image-(2(?:\.5|\.6)?)(?:-(flare|sunburst|economy))?$/);
    if (!version) return null;
    if (version[1] === "2.6" && Array.isArray(body.input_images) && body.input_images.length > 1) return null; // Additional references have their own catalog row.
    const v = version[1].replace(/\./g, "_");
    const tier = version[2] ? `_${version[2]}` : "";
    if (version[1] === "2") return `gpt_image_2_${res}`;
    if (!tier || !["1k", "2k", "4k"].includes(res)) return null;
    return `gpt_image_${v}${tier}_${res}`;
  }
  if (endpoint === "/v1/userWan26Image/start") return "wan26_image";
  if (endpoint === "/v1/userWan27Image/start") return model === "wan2.7-image-pro" ? "wan27_image_pro" : model === "wan2.7-image" ? "wan27_image" : null;
  if (endpoint === "/v1/userQwen2Image/start") {
    if (model === "qwen-image-2.0") return "qwen2_image";
    if (model === "qwen-image-2.0-pro") return "qwen2_image_pro";
    if (model === "qwen-image-3.0") return "qwen3_image";
    if (model === "qwen-image-3.0-pro") return `qwen3_image_pro_${res}`;
    return null;
  }
  if (endpoint === "/v1/userFlux2/start") return model === "flux-2-pro" ? `flux2_${res}` : null;
  if (endpoint === "/v1/userKlingImage/start") {
    if (model === "kling-image-3.0") return "kling_image";
    if (model !== "kling-image-4.0") return null;
    if (body.output_type === "webpage") return `kling_image40_webpage_${res}`;
    if (body.output_type === "ecommerce") return `kling_image40_ecommerce_${token(body.length)}_${res}`;
    if (["single", "series"].includes(body.output_type)) return `kling_image40_${res}`;
    return null;
  }
  if (endpoint === "/v1/seedance2Video/start") {
    // Seedance 2.x base output rates already price generated audio. Reference audio still has no
    // separate/composite billing row, so keep audio_urls unquoted. Video refs use *_per_sec_video
    // rows only when real media metadata was probed (and duration > 0, excluding 2.5 edit = -1).
    if (body.audio_urls?.length) return null;
    const v = String(body.model_version ?? "standard");
    const tier = v === "standard" ? "std" : v;
    const prefix = v === "2.5" ? "seedance25_video" : v === "2.5-flash" ? "seedance25_flash_video" : `seedance2_video_${tier}`;
    if (Array.isArray(body.video_urls) && body.video_urls.length > 0) {
      if (!opts?.inputVideoSecondsMeasured || measuredSeconds(body.input_video_duration) === null) return null;
      const outSec = n(body.duration);
      if (outSec == null || outSec <= 0) return null;
      return `${prefix}_${res}_per_sec_video`;
    }
    return `${prefix}_${res}_per_sec`;
  }
  if (endpoint === "/v1/klingVideo/start") {
    const v = String(body.version ?? "");
    if (v === "4.0" || v === "4.0-flash") return `kling40_${v === "4.0-flash" ? "flash_" : ""}video_${res}${withInput ? "_with_input" : ""}_per_second`;
    const quality = String(body.quality_mode ?? "std");
    const sound = Boolean(body.sound);
    if (body.mode === "motion-control") {
      // Live runs confirm sound: true bills the same motion-control rate (no surcharge):
      // Kling 2.6 Pro sound ON (5s) = $0.70 ($0.14/s), Kling 3.0 Standard sound ON (5s) = $0.55 ($0.11/s).
      if (quality !== "std" && quality !== "pro") return null; // Native 4K is text/image-only on Kling 3.0.
      if (v === "3.0" && body.model_version !== "fast") return `kling30_motion_control_${quality}_per_second`;
      if (v === "2.6") return `kling26_motion_control_${quality}_per_second`;
      return null;
    }
    if (v === "3.0" && body.model_version === "fast") return `kling30_fast_${res}_per_second`;
    if (v === "3.0") return quality === "4k" ? "kling30_video_4k_per_second" : `kling30_video_${quality}${sound ? "_sound" : ""}_per_second`;
    if (v === "2.6") return `kling_video_${quality}${quality === "pro" && sound ? "_sound" : ""}_per_second`;
    return null;
  }
  if (endpoint === "/v1/klingOmni/start") {
    if (body.sound) return null;
    return ({ std: "kling_omni_std_per_second", pro: "kling_omni_pro_per_second", "4k": "kling_omni_4k_per_second" } as Record<string, string>)[String(body.mode)] ?? null;
  }
  if (endpoint === "/v1/userWan30/start") {
    const media = Array.isArray(body.input?.media) ? body.input.media : [];
    const refVideos = media.filter((item: any) => item?.type === "reference_video");
    if (refVideos.length > 0) {
      // Live run (Wan 3.0 Standard 480P, 5s out + 5.17s ref video) charged $0.40 (10s × $0.04/s).
      // Require probed video metadata and an explicit positive duration (excluding -1 auto).
      if (!opts?.inputVideoSecondsMeasured || !refVideos.every((item: any) => measuredSeconds(item?.duration) !== null)) return null;
      const outSec = n(body.parameters?.duration);
      if (outSec == null || outSec <= 0) return null;
    }
    const prime = String(body.model).endsWith("-prime") ? "_prime" : "";
    return `wan30_video${prime}_${res}_per_sec`;
  }
  if (endpoint === "/v1/userWan25/start") {
    if (model === "wan2.5-i2v-preview" && withInput) return `wan25_image2video_${res}_per_sec`;
    if (model === "wan2.6-i2v" && withInput) return `wan26_image2video_${res}_per_sec`;
    if (model === "wan2.6-i2v-flash" && withInput) return `wan26_flash_image2video_${res}_per_sec`;
    // Wan 2.7 shares this endpoint with text, reference, edit and extend modes, but the export
    // only has the image-to-video price family. Live runs confirm text_to_video, image-only
    // reference_image, and video_extend (total output duration, not input+output) bill the same
    // output-duration rate; keep video-ref and video_edit unpriced until separate USD rows or
    // verified charges exist.
    if (model === "wan2.7-i2v") {
      if (body.task_type === "text_to_video" && (res === "720p" || res === "1080p")) return `wan27_image2video_${res}_per_sec`;
      if (["first_frame", "first_last_frame"].includes(body.task_type) && withInput) return `wan27_image2video_${res}_per_sec`;
      if (body.task_type === "video_extend" && body.first_clip_url && (res === "720p" || res === "1080p")) return `wan27_image2video_${res}_per_sec`;
      if (body.task_type === "reference_image" && (res === "720p" || res === "1080p")) {
        const refMedia = Array.isArray(body.reference_media) ? body.reference_media : null;
        const imageOnlyMedia = Boolean(refMedia && refMedia.length > 0 && refMedia.every((item: any) => item?.type === "reference_image"));
        const legacyImages = !refMedia && Array.isArray(body.reference_image_urls) && body.reference_image_urls.length > 0;
        if (imageOnlyMedia || legacyImages) return `wan27_image2video_${res}_per_sec`;
        const measuredVideoMedia = Boolean(
          opts?.inputVideoSecondsMeasured
          && refMedia
          && refMedia.length > 0
          && refMedia.some((item: any) => item?.type === "reference_video")
          && refMedia.every((item: any) => item?.type === "reference_image" || (item?.type === "reference_video" && measuredSeconds(item?.duration) !== null)),
        );
        if (measuredVideoMedia) return `wan27_image2video_${res}_per_sec`;
      }
    }
    return null;
  }
  if (endpoint === "/v1/userWan26R2V/start") {
    // Reference videos add input-video duration that preview builds cannot probe (stand-in 5s).
    // Image-only references carry reference_durations of all 0s; video refs require real metadata.
    const refDurs = Array.isArray(body.reference_durations) ? body.reference_durations : null;
    if (!refDurs || !refDurs.length) return null;
    const allZero = refDurs.every((d: any) => d === 0);
    if (!allZero) {
      if (!opts?.inputVideoSecondsMeasured) return null;
      if (!refDurs.every((d: any) => typeof d === "number" && Number.isFinite(d) && d >= 0)) return null;
    }
    if (res !== "720p" && res !== "1080p") return null;
    if (model === "wan2.6-r2v") return `wan26_r2v_std_${res}_per_sec`;
    if (model === "wan2.6-r2v-flash") return `wan26_r2v_flash_${res}_${body.audio ? "audio" : "no_audio"}_per_sec`;
    return null;
  }
  if (endpoint === "/v1/userWanSpicy/start") {
    const family = model === "wan2.7-i2v-spicy" ? "wan_spicy_27" : model === "wan2.2-i2v-spicy" ? "wan_spicy_22" : "";
    return family ? `${family}_${res}_per_sec` : null;
  }
  if (endpoint === "/v1/happyWanVideo/start") {
    const media = Array.isArray(body.input?.media) ? body.input.media : [];
    const taskType = body.parameters?.reference_task_type;
    if (model !== "happy-wan") return null;
    if (res !== "480p" && res !== "720p" && res !== "1080p") return null;
    const refVideos = media.filter((item: any) => item?.type === "reference_video");
    if (taskType === "edit" || taskType === "extend") {
      if (!refVideos.length) return null;
      if (!refVideos.every((item: any) => measuredSeconds(item?.duration) !== null)) return null;
      if (taskType === "extend") {
        const outSec = n(body.parameters?.duration);
        if (outSec == null || outSec <= 0) return null;
      }
      return `happywan_video_${res}_per_sec`;
    }
    if (refVideos.length && !refVideos.every((item: any) => measuredSeconds(item?.duration) !== null)) return null;
    return `happywan_video_${res}_per_sec`;
  }
  if (endpoint === "/v1/userHappyhorseVideo/start") {
    // Cheap.dev publishes one per-second HappyHorse USD rate family across 480P/720P/1080P
    // (with no separate version/mode rows). 480P is 1.1-only; video-edit bills the input video
    // duration (`input_video_seconds`), only quoted when probed from real video metadata.
    const mode = String(body.mode ?? "");
    const version = String(body.model_version ?? "1.0");
    if (mode === "video-edit") {
      if (version !== "1.0" || !opts?.inputVideoSecondsMeasured || measuredSeconds(body.input_video_seconds) === null) return null;
      return res === "720p" || res === "1080p" ? `happyhorse_video_${res}_per_sec` : null;
    }
    if (!["t2v", "i2v", "r2v"].includes(mode)) return null;
    if (version !== "1.0" && version !== "1.1") return null;
    if (res === "480p") return version === "1.1" ? "happyhorse_video_480p_per_sec" : null;
    if (res === "720p" || res === "1080p") return `happyhorse_video_${res}_per_sec`;
    return null;
  }
  if (endpoint === "/v1/veoVideo/start") return body.model === "veo3_fast" ? "veo_video_fast" : body.model === "veo3" ? "veo_video_quality" : null;
  if (endpoint === "/v1/grokVideo/start") return body.model_version === "1.5" ? "grok_video_kie_v15_per_sec" : body.model_version === "legacy" ? "grok_video_kie_per_sec" : null;
  if (endpoint === "/v1/hailuoVideo/start") {
    // OpenAPI sends model tier "standard" | "pro", while Cheap.dev's live USD catalog keys
    // the standard tier under "std" (e.g. hailuo_video_std_768p_6s). 10s + 1080P is rejected.
    const rawTier = token(body.model);
    const tier = rawTier === "standard" ? "std" : rawTier === "pro" ? "pro" : null;
    if (!tier || (res !== "768p" && res !== "1080p")) return null;
    if (duration !== "6" && duration !== "10") return null;
    if (duration === "10" && res === "1080p") return null;
    return `hailuo_video_${tier}_${res}_${duration}s`;
  }
  if (endpoint === "/v1/minimaxH3Video/start") return res === "2k" ? "minimax_h3_2k_per_sec" : res === "768p" ? "minimax_h3_768p_per_sec" : null;
  if (endpoint === "/v1/userImage2Video/start") {
    // The live catalog has image-to-video base rates, not distinct text/reference/extend rows.
    // V1 auto-audio is separately charged through ThinkSound; extensions and FLF2V still stay
    // unquoted until verified.
    if (body.starting_video_url || body.model_type === "FLF2V") return null;
    const generationMode = String(body.generation_mode ?? "image-to-video");
    if (!["image-to-video", "text-to-video", "reference-to-video"].includes(generationMode)) return null;
    if (generationMode === "text-to-video") {
      // The gateway bills A2E v2 text generations from the same per-second model-version rows:
      // the live run's 5s/$0.15 charge confirms image2video_v2_base ($0.03/s), while v2 Flash
      // uses the documented A2E base rate. V1 does not support text-to-video.
      if (model === "a2e-v2") return "image2video_v2_base";
      if (model === "a2e-v2-flash") return "image2video_base";
      return null;
    }
    if (generationMode === "reference-to-video") {
      // Live run (A2E v2, 5s output + 5.17s reference video, 1 output) charged $0.15, confirming
      // reference-to-video bills output duration at image2video_v2_base ($0.03/s) with no
      // reference-video duration surcharge. v2 Flash follows the documented A2E base rate.
      const hasRefAssets = Array.isArray(body.generation_params?.reference_assets) && body.generation_params.reference_assets.length > 0;
      if (!hasRefAssets) return null;
      if (model === "a2e-v2") return "image2video_v2_base";
      if (model === "a2e-v2-flash") return "image2video_base";
      return null;
    }
    if (model === "a2e" && withInput && !body.auto_add_audio) return "image2video_base";
    if (model === "a2e-v2" && withInput) return "image2video_v2_base";
    if (model === "a2e-v2-flash" && withInput) return "image2video_base";
    return null;
  }
  if (endpoint === "/v1/suno/start") {
    if (body.operation === "generate" && body.input?.audio_urls?.length) return null; // Reference audio is a separate catalog feature.
    const keys: Record<string, string> = {
      generate: "suno_generate", lyrics: "suno_lyrics", boost_style: "suno_boost_style",
      upload_cover: "suno_upload_cover", upload_extend: "suno_upload_extend",
    };
    return keys[String(body.operation)] ?? null;
  }
  if (endpoint === "/v1/userCaptionRemoval/start") return "caption_removal_per_second";
  // Both routes price the probed audio duration; the node's fallback duration is not the actual
  // billing duration, so do not turn it into a misleading USD estimate.
  if (endpoint === "/v1/talkingPhoto/start" || endpoint === "/v1/talkingVideo/start") return null;
  if (endpoint === "/v1/productAvatar/start") return "image_product";
  return null;
}

/**
 * Match a model request to a uniquely identified row in Cheap.dev's live USD catalog.
 * Ambiguous and heuristic-only matches deliberately return no estimate rather than
 * borrowing another model's rate. Catalog prices are always USD; legacy credits are
 * never converted or presented as dollars.
 */
export function estimateFromUsdCatalog(
  usdPrices: Record<string, number>,
  units: Record<string, string>,
  model: { id: string; name?: string; endpoint: string },
  body: Record<string, any>,
  multipliers?: Record<string, number>,
  opts?: UsdEstimateOptions,
): UsdCatalogEstimate | null {
  const key = exactCatalogKey(model.endpoint, body, opts);
  if (!key) return null;
  const basePrice = n(usdPrices[key]);
  const unit = unitOf(units[key]);
  if (basePrice === undefined || !unit) return null;
  let price = basePrice;
  if (model.endpoint === "/v1/userWan25/start" && String(body.model ?? "") === "wan2.6-i2v-flash" && body.audio) {
    const mult = n(multipliers?.wan26_flash_audio_multiplier);
    if (mult === undefined || mult <= 0) return null;
    price = basePrice * mult;
  }
  const duration = durationOf(body);

  // Seedance 2.x with reference videos bills (billableInput + output) × *_per_sec_video rate.
  // Seedance 2.5 and 2.5 Flash enforce a minimum billed input of ceil(2/3 × output).
  if (model.endpoint === "/v1/seedance2Video/start" && Array.isArray(body.video_urls) && body.video_urls.length > 0 && unit === "per_second") {
    const inputSec = measuredSeconds(body.input_video_duration);
    const outputSec = n(body.duration) ?? 0;
    if (!opts?.inputVideoSecondsMeasured || inputSec === null || outputSec <= 0) return null;
    const v = String(body.model_version ?? "standard");
    const minInput = v === "2.5" || v === "2.5-flash" ? Math.ceil((2 * outputSec) / 3 - 1e-9) : 0;
    const billedInput = Math.max(inputSec, minInput);
    const totalSec = billedInput + outputSec;
    // Live run (Seedance 2.0 Mini 480p, 5.17s ref + 5s out @ $0.04/s = $0.4068) charged $0.41 (41 coins).
    const totalUsd = Math.ceil(price * totalSec * GATEWAY_COINS_PER_USD - 1e-9) / GATEWAY_COINS_PER_USD;
    const basisNote = billedInput > inputSec
      ? `${round2(inputSec)}s in → ${round2(billedInput)}s min + ${round2(outputSec)}s out, est. metadata`
      : `${round2(inputSec)}s in + ${round2(outputSec)}s out, est. metadata`;
    return {
      totalUsd,
      unitUsd: price,
      unit,
      unitCount: round2(totalSec),
      key,
      basisNote,
    };
  }

  // Kling 2.6 / 3.0 motion-control omits `duration` and bills measured input video length
  // rounded up with a 0.3s tolerance (same rate with sound on or off, verified live).
  if (model.endpoint === "/v1/klingVideo/start" && body.mode === "motion-control" && unit === "per_second") {
    const rawInputSec = opts?.inputVideoSecondsMeasured ? measuredSeconds(opts.inputVideoSeconds) : null;
    if (rawInputSec !== null) {
      const billedSec = Math.max(1, Math.ceil(rawInputSec - 0.3 - 1e-9));
      return {
        totalUsd: price * billedSec,
        unitUsd: price,
        unit,
        unitCount: billedSec,
        key,
        basisNote: `input ${round2(rawInputSec)}s → ${billedSec}s billed, est. metadata`,
      };
    }
  }

  // Wan 3.0 reference mode with video inputs bills (input capped at 5s + output).
  // Matches live run: Standard 480P, 5s out + 5.17s ref video = $0.40 (10s × $0.04/s).
  // Matches Wan 2.6 R2V / Wan 2.7's 5s cap; a >6s ref video test will verify cap vs whole-second rounding.
  if (model.endpoint === "/v1/userWan30/start" && unit === "per_second") {
    const media = Array.isArray(body.input?.media) ? body.input.media : [];
    const refVideos = media.filter((item: any) => item?.type === "reference_video");
    if (refVideos.length > 0) {
      if (!opts?.inputVideoSecondsMeasured || duration == null || duration <= 0) return null;
      const rawInputSec = refVideos.reduce((sum: number, item: any) => sum + (measuredSeconds(item?.duration) ?? 0), 0);
      if (rawInputSec <= 0) return null;
      const inputSec = Math.min(5, rawInputSec);
      const totalSec = inputSec + duration;
      return {
        totalUsd: price * totalSec,
        unitUsd: price,
        unit,
        unitCount: round2(totalSec),
        key,
        basisNote: `${round2(inputSec)}s in${rawInputSec > 5 ? " (5s cap)" : ""} + ${round2(duration)}s out, est. metadata`,
      };
    }
  }

  // Wan 2.6 R2V with reference videos bills (capped input + output) with a 5s total input cap.
  if (model.endpoint === "/v1/userWan26R2V/start" && unit === "per_second") {
    const refDurs = Array.isArray(body.reference_durations) ? body.reference_durations : [];
    const hasVideoRef = refDurs.some((d: any) => Number(d) > 0);
    if (hasVideoRef) {
      if (!opts?.inputVideoSecondsMeasured || duration == null || duration <= 0) return null;
      const rawInput = refDurs.reduce((sum: number, d: any) => sum + (Number(d) > 0 ? Number(d) : 0), 0);
      const inputSec = Math.min(5, rawInput);
      const totalSec = inputSec + duration;
      return {
        totalUsd: price * totalSec,
        unitUsd: price,
        unit,
        unitCount: round2(totalSec),
        key,
        basisNote: `${round2(inputSec)}s in${rawInput > 5 ? " (5s cap)" : ""} + ${round2(duration)}s out, est. metadata`,
      };
    }
  }

  // Wan 2.7 reference mode with video inputs bills (input capped at 5s + output).
  if (model.endpoint === "/v1/userWan25/start" && body.model === "wan2.7-i2v" && body.task_type === "reference_image" && unit === "per_second") {
    const refMedia = Array.isArray(body.reference_media) ? body.reference_media : [];
    const refVideos = refMedia.filter((item: any) => item?.type === "reference_video");
    if (refVideos.length > 0) {
      if (!opts?.inputVideoSecondsMeasured || duration == null || duration <= 0) return null;
      const rawInputSec = refVideos.reduce((sum: number, item: any) => sum + (measuredSeconds(item?.duration) ?? 0), 0);
      if (rawInputSec <= 0) return null;
      const inputSec = Math.min(5, rawInputSec);
      const totalSec = inputSec + duration;
      return {
        totalUsd: price * totalSec,
        unitUsd: price,
        unit,
        unitCount: round2(totalSec),
        key,
        basisNote: `${round2(inputSec)}s in${rawInputSec > 5 ? " (5s cap)" : ""} + ${round2(duration)}s out, est. metadata`,
      };
    }
  }

  // HappyWan with reference videos (including edit & extend) bills ceil(rate × (input + output));
  // edits use the measured input video duration for both input and output.
  if (model.endpoint === "/v1/happyWanVideo/start") {
    const media = Array.isArray(body.input?.media) ? body.input.media : [];
    const refVideos = media.filter((item: any) => item?.type === "reference_video");
    const taskType = body.parameters?.reference_task_type;
    if (refVideos.length > 0 && unit === "per_second") {
      const inputSec = refVideos.reduce((sum: number, item: any) => sum + (measuredSeconds(item?.duration) ?? 0), 0);
      const outputSec = taskType === "edit" ? inputSec : n(body.parameters?.duration) ?? 0;
      if (inputSec <= 0 || outputSec <= 0) return null;
      const totalSecRaw = inputSec + outputSec;
      const totalUsd = Math.ceil(price * totalSecRaw * GATEWAY_COINS_PER_USD - 1e-9) / GATEWAY_COINS_PER_USD;
      return {
        totalUsd,
        unitUsd: price,
        unit,
        unitCount: round2(totalSecRaw),
        key,
        basisNote: `${round2(inputSec)}s in + ${round2(outputSec)}s out, est. metadata`,
      };
    }
  }

  // HappyHorse video-edit bills the input video duration (`input_video_seconds`).
  if (model.endpoint === "/v1/userHappyhorseVideo/start" && body.mode === "video-edit" && unit === "per_second") {
    const inputSec = measuredSeconds(body.input_video_seconds);
    if (inputSec === null) return null;
    return {
      totalUsd: price * inputSec,
      unitUsd: price,
      unit,
      unitCount: round2(inputSec),
      key,
      basisNote: "input video, est. metadata",
    };
  }

  const count = countOf(body);
  let unitCount: number;
  switch (unit) {
    case "per_image":
    case "per_output":
    case "per_video":
      unitCount = count;
      break;
    case "per_second":
      if (duration == null || duration <= 0) return null;
      unitCount = duration * count;
      break;
    case "per_minute":
      if (duration == null || duration <= 0) return null;
      unitCount = (duration / 60) * count;
      break;
    default:
      unitCount = 1;
  }

  return {
    totalUsd: price * unitCount,
    unitUsd: price,
    unit: unit,
    unitCount,
    key: key,
  };
}

export function formatUsd(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  }).format(amount);
}

export function usdEstimateBasis(estimate: UsdCatalogEstimate): string {
  const unitLabel: Record<UsdBillingUnit, string> = {
    per_image: "image", per_output: "output", per_use: "use", per_request: "request",
    per_generation: "generation", per_video: "video", per_second: "second", per_minute: "minute",
  };
  const count = estimate.unit === "per_second" || estimate.unit === "per_minute"
    ? `${estimate.unitCount} ${unitLabel[estimate.unit]}${estimate.unitCount === 1 ? "" : "s"}`
    : `${estimate.unitCount} ${unitLabel[estimate.unit]}${estimate.unitCount === 1 ? "" : "s"}`;
  const note = estimate.basisNote ? ` (${estimate.basisNote})` : "";
  return `${formatUsd(estimate.unitUsd)} / ${unitLabel[estimate.unit]} × ${count}${note} · live catalog`;
}
