import type { ModelDef } from "./types";

/**
 * A2E credit rates transcribed from A2E's public pricing page, supplied by the product owner:
 * https://video.a2e.ai/pricing. Rates are provider credits, not USD, and are deliberately limited
 * to model variants and request dimensions that map explicitly to the published table.
 */
export const A2E_PRICING_SOURCE = "https://video.a2e.ai/pricing";

export interface A2eCreditEstimate {
  credits: number;
  basis: string;
}

const positive = (n: unknown): number | null => {
  const x = typeof n === "number" ? n : Number(n);
  return Number.isFinite(x) && x > 0 ? x : null;
};
const outputs = (body: Record<string, any>) => Math.max(1, Math.round(positive(body.max_images ?? body.number_of_images) ?? 1));
const norm = (value: unknown) => String(value ?? "").trim().toLowerCase().replace(/\s+/g, "");

/** Return null for every model/mode/rate row not explicitly stated by A2E's published page. */
export function estimateA2eCredits(def: Pick<ModelDef, "endpoint">, body: Record<string, any>): A2eCreditEstimate | null {
  if (def.endpoint === "/v1/userImage2Video/start") {
    // A2E V1 and V2 Flash are 6 credits/s and A2E V2 is 8 credits/s across all generation modes.
    const rate = body.model_version === "a2e" || body.model_version === "a2e-v2-flash"
      ? 6
      : body.model_version === "a2e-v2"
        ? 8
        : null;
    const seconds = positive(body.video_time);
    if (rate == null || seconds == null) return null;
    const total = rate * seconds * outputs(body);
    const version = body.model_version === "a2e" ? "V1" : body.model_version === "a2e-v2-flash" ? "V2 Flash" : "V2";
    const mode = body.generation_mode || "video";
    return { credits: total, basis: `A2E ${version} ${mode}: ${rate} credits/s × ${seconds}s × ${outputs(body)} output${outputs(body) === 1 ? "" : "s"}` };
  }

  if (def.endpoint === "/v1/seedance2Video/start") {
    // Only base generation is priced here. A2E's table specifies separate input+output rates
    // for reference-video requests; do not estimate those without verified measured input lengths.
    if (body.video_urls?.length || body.audio_urls?.length || body.omni_reference_task_type === "edit") return null;
    const version = norm(body.model_version || "standard");
    const resolution = norm(body.resolution);
    const duration = positive(body.duration);
    const rateTable: Record<string, Record<string, number>> = {
      standard: { "480p": 40, "720p": 80, "1080p": 185, "4k": 380 },
      fast: { "480p": 15, "720p": 30 },
      mini: { "480p": 8, "720p": 15 },
      "2.5": { "480p": 50, "720p": 115, "1080p": 280, "4k": 460 },
      "2.5-flash": { "480p": 35, "720p": 76 },
      "2.6": { "720p": 130, "1080p": 315, "4k": 510 },
    };
    const rate = rateTable[version]?.[resolution];
    if (!rate || !duration) return null;
    return { credits: rate * duration, basis: `Seedance ${version} ${resolution}: ${rate} credits/s × ${duration}s` };
  }

  if (def.endpoint === "/v1/klingVideo/start") {
    const version = norm(body.version);
    const quality = norm(body.quality_mode || "std");
    const duration = positive(body.duration);
    if (!duration) return null;
    if (version === "3.0" && body.model_version === "fast") {
      const resolution = norm(body.resolution || (quality === "pro" ? "1080p" : "720p"));
      const rate = resolution === "720p" ? 35 : resolution === "1080p" ? 45 : null;
      if (!rate) return null;
      return { credits: rate * duration, basis: `Kling 3.0 Fast ${resolution}: ${rate} credits/s × ${duration}s` };
    }
    if (body.model_version === "fast") return null;
    if (version === "4.0") {
      if (body.mode === "reference-to-video" || body.mode === "reference" || body.video_urls?.length) return null;
      const resolution = norm(body.resolution || "720p");
      const rate = resolution === "720p" ? 80 : resolution === "1080p" ? 120 : null;
      if (!rate) return null;
      return { credits: rate * duration, basis: `Kling 4.0 ${resolution}: ${rate} credits/s × ${duration}s` };
    }
    if (version === "4.5") {
      const resolution = norm(body.resolution || "480p");
      const rate = resolution === "480p" ? 35 : resolution === "1080p" ? 125 : null;
      if (!rate) return null;
      return { credits: rate * duration, basis: `Kling 4.5 Preview ${resolution}: ${rate} credits/s × ${duration}s` };
    }
    if (version === "3.0" && body.mode !== "motion-control" && quality === "4k") {
      return { credits: 140 * duration, basis: `Kling 3.0 4K: 140 credits/s × ${duration}s` };
    }
    if (!["std", "pro"].includes(quality)) return null;
    let rate: number | null = null;
    if (body.mode === "motion-control") {
      rate = version === "2.6" ? (quality === "std" ? 40 : 55) : version === "3.0" ? (quality === "std" ? 41 : 55) : null;
    } else if (version === "2.6") {
      rate = quality === "std" ? 20 : body.sound ? 75 : 35;
    } else if (version === "3.0") {
      rate = quality === "std" ? (body.sound ? 40 : 27) : body.sound ? 55 : 35;
    }
    if (!rate) return null;
    return { credits: rate * duration, basis: `Kling ${version} ${body.mode === "motion-control" ? "motion control " : ""}${quality}${body.sound ? " with sound" : ""}: ${rate} credits/s × ${duration}s` };
  }

  if (def.endpoint === "/v1/pixverseV7Video/start") {
    if (body.reference_video_urls?.length || body.video_urls?.length) return null;
    const quality = norm(body.quality || "1080p");
    const duration = positive(body.duration);
    const rates: Record<string, number> = { "480p": 20, "720p": 40, "1080p": 75, "2k": 135 };
    const rate = rates[quality];
    if (!rate || !duration) return null;
    return { credits: rate * duration, basis: `PixVerse V7 ${quality.toUpperCase()}: ${rate} credits/s × ${duration}s` };
  }

  if (def.endpoint === "/v1/klingOmni/start") {
    const mode = norm(body.mode || "std");
    const duration = positive(body.duration);
    const rate = mode === "std" ? 45 : mode === "pro" ? 57 : mode === "4k" ? 140 : null;
    if (!rate || !duration) return null;
    return { credits: rate * duration, basis: `Kling 3.0 Omni ${mode.toUpperCase()}: ${rate} credits/s × ${duration}s` };
  }

  if (def.endpoint === "/v1/userWan25/start" || def.endpoint === "/v1/userWanSpicy/start") {
    const model = norm(body.model);
    const resolution = norm(body.resolution);
    const duration = positive(body.duration);
    const rateByResolution: Record<string, number> = { "480p": 15, "720p": 30, "1080p": 38 };
    const wan27Rate: Record<string, number> = { "720p": 30, "1080p": 45 };
    const spicyRate: Record<string, number> = {
      "wan2.7-i2v-spicy|720p": 50, "wan2.7-i2v-spicy|1080p": 75,
      "wan2.2-i2v-spicy|480p": 10, "wan2.2-i2v-spicy|720p": 20,
    };
    let rate: number | undefined;
    if (["wan2.5-i2v-preview", "wan2.6-i2v", "wan2.6-i2v-flash"].includes(model)) {
      if (!body.image_url || !rateByResolution[resolution]) return null;
      rate = rateByResolution[resolution];
    } else if (model === "wan2.7-i2v") {
      if (!["text_to_video", "first_frame", "first_last_frame"].includes(body.task_type) || !wan27Rate[resolution]) return null;
      if (["first_frame", "first_last_frame"].includes(body.task_type) && !body.image_url && !body.first_frame_url) return null;
      rate = wan27Rate[resolution];
    } else if (model.includes("spicy")) {
      rate = spicyRate[`${model}|${resolution}`];
    }
    if (!rate || !duration) return null;
    return { credits: rate * duration, basis: `A2E ${model} ${resolution}: ${rate} credits/s × ${duration}s` };
  }

  if (def.endpoint === "/v1/userWan30/start") {
    const resolution = norm(body.parameters?.resolution);
    const duration = positive(body.parameters?.duration);
    const model = norm(body.model);
    const rates: Record<string, number> = {
      "wan3.0-video|480p": 13, "wan3.0-video|720p": 25, "wan3.0-video|1080p": 50,
      "wan3.0-video-prime|480p": 21, "wan3.0-video-prime|720p": 42, "wan3.0-video-prime|1080p": 84,
    };
    // Reference video billing is not described in the supplied table, so do not estimate it.
    const media = Array.isArray(body.input?.media) ? body.input.media : [];
    if (media.some((item: any) => item?.type === "reference_video" || item?.type === "reference_audio")) return null;
    const rate = rates[`${model}|${resolution}`];
    if (!rate || !duration) return null;
    return { credits: rate * duration, basis: `Wan 3.0 ${model.endsWith("prime") ? "Prime" : "Standard"} ${resolution}: ${rate} credits/s × ${duration}s` };
  }

  if (def.endpoint === "/v1/happyWanVideo/start") {
    const resolution = norm(body.parameters?.resolution);
    const duration = positive(body.parameters?.duration);
    const media = Array.isArray(body.input?.media) ? body.input.media : [];
    if (media.some((item: any) => item?.type === "reference_video" || item?.type === "reference_audio")) return null;
    const rate: Record<string, number> = { "480p": 25, "720p": 50, "1080p": 100 };
    const value = rate[resolution];
    if (!value || !duration) return null;
    return { credits: value * duration, basis: `Happy Wan ${resolution}: ${value} credits/s × ${duration}s` };
  }

  if (def.endpoint === "/v1/userHappyhorseVideo/start") {
    const resolution = norm(body.resolution);
    const rates: Record<string, number> = { "480p": 25, "720p": 45, "1080p": 55 };
    const rate = rates[resolution];
    if (!rate) return null;
    if (body.mode === "video-edit") {
      const inputSeconds = positive(body.input_video_seconds);
      if (!inputSeconds) return null;
      return { credits: rate * inputSeconds * 2, basis: `HappyHorse edit: ${inputSeconds}s input × 2 × ${rate} credits/s` };
    }
    if (!["t2v", "i2v", "r2v"].includes(body.mode)) return null;
    const duration = positive(body.duration);
    if (!duration || (resolution === "480p" && body.model_version !== "1.1")) return null;
    return { credits: rate * duration, basis: `HappyHorse ${resolution}: ${rate} credits/s × ${duration}s` };
  }

  if (def.endpoint === "/v1/minimaxH3Video/start") {
    if (body.mode === "reference-to-video" && (body.reference_video_urls?.length || body.reference_audio_urls?.length)) return null;
    const resolution = norm(body.resolution);
    const rate = resolution === "768p" ? 40 : resolution === "2k" ? 65 : null;
    const duration = positive(body.duration);
    if (!rate || !duration) return null;
    return { credits: rate * duration, basis: `MiniMax H3 ${resolution}: ${rate} credits/s × ${duration}s` };
  }

  if (def.endpoint === "/v1/grokVideo/start") {
    const duration = positive(body.duration);
    if (!duration || body.model_version !== "1.5" && body.model_version !== "legacy") return null;
    return { credits: 40 * duration, basis: `Grok Imagine Video: 40 credits/s × ${duration}s` };
  }

  if (def.endpoint === "/v1/userGptImage/start") {
    const model = norm(body.model);
    const resolution = norm(body.resolution || "1k");
    const quality = norm(body.quality || "medium");
    const referenceCount = Array.isArray(body.input_images) ? body.input_images.length : 0;
    if (body.output_format && norm(body.output_format) !== "png") return null;
    if (body.aspect_ratio && norm(body.aspect_ratio) !== "1:1") return null;
    let price: number | null = null;
    if (model === "gpt-image-1.5") price = quality === "medium" ? 20 : quality === "high" ? 55 : null;
    else {
      // The published 2.x figures are explicitly a 1:1, medium, PNG estimate; leave other
      // qualities/formats unpriced because A2E says its generation page estimates those separately.
      if (quality !== "medium") return null;
    }
    if (model === "gpt-image-2") price = ({ "1k": 20, "2k": 25, "4k": 45 } as Record<string, number>)[resolution] ?? null;
    else if (["gpt-image-2.5-flare", "gpt-image-2.5-sunburst"].includes(model)) price = ({ "1k": 20, "2k": 25, "4k": 45 } as Record<string, number>)[resolution] ?? null;
    else if (["gpt-image-2.6-flare", "gpt-image-2.6-sunburst"].includes(model)) {
      price = ({ "1k": 20, "2k": 40, "4k": 67 } as Record<string, number>)[resolution] ?? null;
      if (price != null) price += 6 * referenceCount;
    } else if (model === "gpt-image-2.6-economy" && resolution === "1k") price = 13;
    return price == null ? null : { credits: price, basis: `A2E ${model} ${resolution}: ${price} credits${referenceCount ? ` including ${referenceCount} reference surcharge${referenceCount === 1 ? "" : "s"}` : ""}` };
  }

  if (def.endpoint === "/v1/userQwen2Image/start") {
    const model = norm(body.model);
    const resolution = norm(body.resolution || "1k");
    const rates: Record<string, number> = {
      "qwen-image-2.0": 12, "qwen-image-2.0-pro": 28, "qwen-image-3.0": 15,
      "qwen-image-3.0-pro|1k": 20, "qwen-image-3.0-pro|2k": 35,
    };
    const price = rates[model] ?? rates[`${model}|${resolution}`];
    return price == null ? null : { credits: price, basis: `A2E ${model} ${resolution}: ${price} credits/image` };
  }

  if (def.endpoint === "/v1/userGrokImage/start") {
    return { credits: 12, basis: "Grok Imagine Image 2.0: 12 credits/image" };
  }

  if (def.endpoint === "/v1/imageBackgroundRemoval/start") {
    return { credits: 0, basis: "Background Removal: Free (0 credits)" };
  }

  if (def.endpoint === "/v1/userFlux2/start") {
    const resolution = norm(body.resolution);
    if (body.model === "flux-2-pro") {
      const price = resolution === "1k" ? 13 : resolution === "2k" ? 18 : null;
      return price == null ? null : { credits: price, basis: `Flux 2 Pro ${resolution}: ${price} credits/image` };
    }
    if (body.model === "flux-3-klein") {
      const price = resolution === "1k" ? 12 : resolution === "2k" || resolution === "4k" ? 25 : null;
      return price == null ? null : { credits: price, basis: `Flux 3 Klein ${resolution}: ${price} credits/image` };
    }
    return null;
  }



  if (def.endpoint === "/v1/productAvatar/start") {
    return { credits: 10, basis: "Product Avatar: 10 credits/task" };
  }

  if (def.endpoint === "/v1/userVoice/training") {
    const model = norm(body.model || "a2e");
    const prices: Record<string, number> = { a2e: 0, cartesia: 100, minimax: 200, elevenlabs: 200 };
    const credits = prices[model];
    return credits == null ? null : { credits, basis: model === "a2e" ? "A2E standard voice clone: free" : "Advanced " + model + " voice clone: " + credits + " credits/task" };
  }

  if (def.endpoint === "/v1/userPhotobook/start") {
    const count = positive(body.total_count);
    if (!count || ![4, 8, 12, 16].includes(count)) return null;
    const credits = (count / 4) * 40;
    return { credits, basis: "Photobook: 40 credits / 4 photos × " + (count / 4) + " batch" + (count === 4 ? "" : "es") };
  }

  if (def.endpoint === "/v1/userWan27Image/start") {
    const price = body.model === "wan2.7-image" ? 10 : body.model === "wan2.7-image-pro" ? 40 : null;
    return price == null ? null : { credits: price, basis: `Wan 2.7 Image${body.model.endsWith("-pro") ? " Pro" : ""}: ${price} credits/image` };
  }

  if (def.endpoint === "/v1/userKlingImage/start") {
    const model = norm(body.model);
    const resolution = norm(body.resolution);
    const referenceCount = Array.isArray(body.input_images) ? body.input_images.length : 0;
    const count = Math.max(1, Math.round(positive(body.output_type === "series" ? body.series_amount : body.n) ?? 1));
    if (model === "kling-image-3.0") return { credits: 10 * count, basis: `Kling Image 3.0: 10 credits/image × ${count}` };
    if (model !== "kling-image-4.0") return null;
    if (body.output_type === "webpage") {
      const price = ({ "1k": 275, "2k": 300 } as Record<string, number>)[resolution];
      return price == null ? null : { credits: price, basis: `Kling Image webpage ${resolution}: ${price} credits/task` };
    }
    if (body.output_type === "ecommerce") {
      const price = ({ "1k|short": 120, "1k|medium": 235, "1k|long": 390, "2k|short": 140, "2k|medium": 275, "2k|long": 430 } as Record<string, number>)[`${resolution}|${norm(body.length)}`];
      return price == null ? null : { credits: price, basis: `Kling Image ecommerce ${resolution}/${norm(body.length)}: ${price} credits/task` };
    }
    if (!["single", "series"].includes(body.output_type)) return null;
    const rate = ({ "2k": 30, "4k": 45, "8k": 80 } as Record<string, number>)[resolution];
    if (rate == null) return null;
    const total = (rate + referenceCount * 2) * count;
    return { credits: total, basis: `Kling Image 4.0 ${resolution}: ${rate} credits/image + ${referenceCount} × 2 reference credits` };
  }

  if (def.endpoint === "/v1/userText2Image/start") {
    const model = norm(body.model_type);
    const version = norm(body.model_version);
    const resolution = norm(body.resolution).replace(/p$/, "");
    const count = outputs(body);
    let perImage: number | null = null;
    let referenceSurcharge = 0;
    let label = "";

    if (model === "a2e" || model === "a2e-v2" || model === "a2e-v3") {
      // A2E publishes 10 credits for 1K/1080P and 25 for 2K. V3 also exposes 4K,
      // but the public price table does not state a 4K rate, so leave that estimate unknown.
      if (!["1k", "1080", "2k"].includes(resolution)) return null;
      perImage = resolution === "2k" ? 25 : 10;
      label = `A2E Image ${model === "a2e-v3" ? "V3 " : ""}${resolution.toUpperCase()}`;
    } else if (model === "zimage") {
      perImage = 8;
      label = "Z-Image";
    } else if (model === "seedream") {
      const refs = Array.isArray(body.input_images) ? body.input_images.length : 0;
      if (version === "4.5" || version === "5.0") {
        perImage = 25;
        label = `Seedream ${version}`;
      } else if (version === "5.5") {
        if (!["1k", "1.5k", "2k"].includes(resolution)) return null;
        perImage = resolution === "2k" ? 20 : 12;
        referenceSurcharge = refs * 4;
        label = `Seedream 5.5 ${resolution.toUpperCase()}`;
      } else if (version === "5.0-pro") {
        if (!["1k", "2k"].includes(resolution)) return null;
        perImage = resolution === "2k" ? 25 : 12;
        referenceSurcharge = Math.max(0, refs - 1);
        label = `Seedream 5.0 Pro ${resolution.toUpperCase()}`;
      } else return null;
    } else return null;

    const credits = (perImage + referenceSurcharge) * count;
    return { credits, basis: `${label}: ${perImage} credits/image${referenceSurcharge ? ` + ${referenceSurcharge} reference credits/output` : ""} × ${count} output${count === 1 ? "" : "s"}` };
  }

  if (def.endpoint === "/v1/userNanoBanana/start") {
    const model = norm(body.model);
    const resolution = norm(body.image_size).replace(/p$/, "");
    const count = outputs(body);
    let perImage: number | null = null;
    let label = "";
    if (model === "nano-banana") {
      perImage = 8; label = "Nano Banana";
    } else if (model === "nano-banana-pro") {
      perImage = resolution === "1k" || resolution === "2k" ? 45 : resolution === "4k" ? 60 : null;
      label = `Nano Banana Pro ${resolution.toUpperCase()}`;
    } else if (model === "nano-banana-3" || model === "nano-banana-3-layer-decomposition") {
      perImage = ({ "1k": 10, "2k": 15, "4k": 25, "8k": 45 } as Record<string, number>)[resolution] ?? null;
      label = `Nano Banana 3 ${resolution.toUpperCase()}`;
      if (model === "nano-banana-3-layer-decomposition") {
        if (perImage == null) return null;
        const layers = positive(body.num_layers) ?? 6;
        // Published six-layer task rates are 6× the matching Nano Banana 3 per-image rate.
        return { credits: perImage * layers, basis: `${label} layer decomposition: ${perImage} credits/layer × ${layers} selected layers` };
      }
    } else return null;
    if (perImage == null) return null;
    return { credits: perImage * count, basis: `${label}: ${perImage} credits/image × ${count} output${count === 1 ? "" : "s"}` };
  }
  return null;
}

/** Conservative preflight equivalent for the standalone Models page, before input URLs are built. */
export function estimateA2eCreditsFromParams(
  def: Pick<ModelDef, "id" | "endpoint">,
  params: Record<string, any>,
  referenceImages = 0,
  manual: Record<string, string[]> = {},
): A2eCreditEstimate | null {
  if (def.id === "a2e-image") return estimateA2eCredits(def, {
    model_type: params.model_type, resolution: params.resolution, max_images: params.max_images,
  });
  if (def.id === "seedream") return estimateA2eCredits(def, {
    model_type: "seedream", model_version: params.model_version, resolution: params.resolution,
    max_images: params.max_images, input_images: Array.from({ length: referenceImages }, (_, i) => `ref-${i}`),
  });
  if (def.id === "gpt-image") return estimateA2eCredits(def, {
    model: params.model, resolution: params.resolution ?? "1K", quality: params.quality,
    aspect_ratio: params.aspect_ratio, output_format: params.output_format,
    input_images: Array.from({ length: referenceImages }, (_, i) => `ref-${i}`),
  });
  if (def.id === "qwen-image") return estimateA2eCredits(def, { model: params.model, resolution: params.resolution ?? "1K" });
  if (def.id === "flux") return estimateA2eCredits(def, { model: params.model, resolution: params.resolution });
  if (def.id === "wan-2.6-image") return estimateA2eCredits(def, {});
  if (def.id === "wan-2.7-image") return estimateA2eCredits(def, { model: params.model });
  if (def.id === "photobook") return estimateA2eCredits(def, { total_count: params.total_count });
  if (def.id === "product-avatar") return estimateA2eCredits(def, {});
  if (def.id === "voice-clone") return estimateA2eCredits(def, { model: params.model });
  if (def.id === "kling-image") return estimateA2eCredits(def, {
    model: params.model, resolution: params.resolution, output_type: params.output_type,
    n: params.n, series_amount: params.series_amount, length: params.length,
    input_images: Array.from({ length: referenceImages }, (_, i) => `ref-${i}`),
  });
  if (def.id === "nano-banana") return estimateA2eCredits(def, {
    model: params.model, image_size: params.image_size, max_images: params.number_of_images,
    num_layers: params.num_layers,
  });
  if (def.id === "a2e-video") {
    const referenceAssets = [
      ...(manual.refImages ?? []).map((url) => ({ type: "image", url })),
      ...(manual.refVideos ?? []).map((url) => ({ type: "video", url })),
      ...(manual.refAudios ?? []).map((url) => ({ type: "audio", url })),
    ];
    return estimateA2eCredits(def, {
      model_version: params.model_version,
      generation_mode: params.gmode === "image-to-video" ? "image-to-video" : params.gmode,
      video_time: params.gmode === "reference-to-video" ? params.video_time_sel : params.video_time,
      number_of_images: params.number_of_images,
      image_url: manual.image?.[0],
      generation_params: params.gmode === "reference-to-video" ? { reference_assets: referenceAssets } : undefined,
      model_type: params.gmode === "first-last-frame" ? "FLF2V" : undefined,
    });
  }
  if (["wan-2.5", "wan-2.6", "wan-2.7"].includes(def.id)) return estimateA2eCredits(def, {
    model: params.model ?? (def.id === "wan-2.5" ? "wan2.5-i2v-preview" : def.id === "wan-2.6" ? "wan2.6-i2v" : "wan2.7-i2v"),
    task_type: params.task_type, duration: params.duration, resolution: params.resolution,
    image_url: referenceImages > 0 ? "provided-image" : undefined,
    first_frame_url: referenceImages > 0 ? "provided-image" : undefined,
  });
  if (def.id === "wan-spicy") return estimateA2eCredits(def, {
    model: params.model, duration: params.duration_s, resolution: params.resolution,
  });
  if (["seedance-2.0", "seedance-2.5", "seedance-2.5-flash"].includes(def.id)) {
    if (params.mode === "reference") return null;
    return estimateA2eCredits(def, {
      model_version: params.model_version, resolution: params.resolution, duration: params.duration,
    });
  }
  if (def.id === "pixverse-v7") return estimateA2eCredits(def, {
    quality: params.quality, duration: params.duration,
  });
  if (def.id === "kling-4.0") return estimateA2eCredits(def, {
    version: "4.0", mode: params.mode, resolution: params.resolution, duration: params.duration,
  });
  if (def.id === "kling-4.5") return estimateA2eCredits(def, {
    version: "4.5", mode: params.mode, resolution: params.resolution, duration: params.duration,
  });
  if (def.id === "kling-omni") return estimateA2eCredits(def, {
    mode: params.mode, duration: params.duration,
  });
  if (["kling-2.6", "kling-3.0"].includes(def.id)) return estimateA2eCredits(def, {
    version: def.id === "kling-2.6" ? "2.6" : "3.0", model_version: params.model_version,
    quality_mode: params.quality_mode, mode: params.mode, sound: params.sound, duration: params.duration,
  });
  if (def.id === "wan-3.0") {
    if (params.mode === "reference") return null;
    return estimateA2eCredits(def, {
      model: params.model, parameters: { resolution: params.resolution, duration: params.duration }, input: { media: [] },
    });
  }
  if (def.id === "happy-wan") {
    if (["video-edit", "video-extend", "reference-to-video"].includes(String(params.mode))) return null;
    return estimateA2eCredits(def, {
      model: "happy-wan", parameters: { resolution: params.resolution, duration: params.duration, reference_task_type: "auto" }, input: { media: [] },
    });
  }
  if (def.id === "happyhorse") return estimateA2eCredits(def, {
    mode: params.mode, model_version: params.model_version, resolution: params.resolution, duration: params.duration,
  });
  if (def.id === "minimax-h3") {
    if (params.mode === "reference-to-video") return null;
    return estimateA2eCredits(def, { mode: params.mode, resolution: params.resolution, duration: params.duration });
  }
  if (def.id === "grok-video") return estimateA2eCredits(def, { model_version: params.model_version, duration: params.duration });
  return null;
}
