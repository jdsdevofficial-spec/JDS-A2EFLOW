import type { ModelDef, Params } from "../types";
import type { TextLimit } from "../limits";
import { area, num, o, pImg, pPrompt, sel, sld, tog } from "./helpers";

/**
 * A limit that follows the selected model. Every image endpoint here publishes one number per model
 * rather than one per endpoint, so the field is resolved against the params the user picked.
 *
 * A model in the list with no entry gets no limit: the prompt is left to the provider's own rejection
 * instead of being measured against a number nobody published for it.
 */
const perModel = (field: string, table: Record<string, number>, source: string): ((p: Params) => TextLimit[]) =>
  (p) => {
    const max = table[String(p[field] ?? "")];
    return max ? [{ key: "prompt", max, source }] : [];
  };

/**
 * Wan's image limit is its own: 5,000, where every Wan image-to-video endpoint takes 1,000.
 *
 * Stated separately rather than reusing the video group's constant — the same brand, a different
 * ceiling, and the request bodies are different endpoints.
 */
const WAN_IMAGE_LIMITS: TextLimit[] = [{ key: "prompt", max: 5000, source: "Wan Image" }];

const A = (...r: string[]) => o(...r);
const imgs = (max: (p: Params) => number, min = 0) => pImg("images", "Input images", max, { min, hint: "Optional — enables image edit / composition" });

const base = (m: Partial<ModelDef> & Pick<ModelDef, "id" | "name" | "desc" | "endpoint" | "detail" | "fields" | "ports" | "build">): ModelDef => ({
  kind: "image", out: ["image"], group: "Image", ...m,
});

const a2eImage = base({
  id: "a2e-image", name: "A2E Image", group: "A2E", desc: "A2E v1 / v2 / v3 (MiniMax H3 Image) and Z-Image. V3 takes up to 16 references.",
  badge: "16 refs", endpoint: "/v1/userText2Image/start", detail: (id) => `/v1/userText2Image/${id}`,
  // One select, four models, three different ceilings: A2E v1 / v2 take 2,500, v3 takes 8,192 (the
  // MiniMax H3 Image path), and Z-Image takes 2,500. Resolved per model because the node's field is a
  // single control over four different back ends.
  textLimits: perModel("model_type", { a2e: 2500, "a2e-v2": 2500, "a2e-v3": 8192, zimage: 2500 }, "A2E Image"),
  fields: [
    sel("model_type", "Model", o(["a2e", "A2E v1"], ["a2e-v2", "A2E v2"], ["a2e-v3", "A2E v3"], ["zimage", "Z-Image"]), "a2e-v3", { full: true }),
    sel("aspect_ratio", "Aspect ratio", A("1:1", "4:3", "3:4", "16:9", "9:16", "2:3", "3:2", "21:9"), "1:1", { show: (p) => p.model_type === "a2e-v3" }),
    // V3 accepts 1080P / 2K / 4K; V1 / V2 / Z-Image accept 1K / 1080P / 2K.
    // Pricing is estimated separately from Cheap.dev's live USD catalog.
    sel("resolution", "Resolution", (p) => (p.model_type === "a2e-v3"
      ? o("1080P", "2K", "4K")
      : o("1K", "1080P", "2K")), "1080P", { full: true }),
    num("width", "Width", 1024, { show: (p) => p.model_type !== "a2e-v3", min: 256, max: 2048, hint: "Aspect-ratio hint" }),
    num("height", "Height", 1024, { show: (p) => p.model_type !== "a2e-v3", min: 256, max: 2048 }),
    sld("max_images", "Outputs", 1, 8, 1),
    tog("force_generate", "Force generate", false, { adv: true, show: () => false, hint: "Generate even when A2E's content check would hold the job" }),
  ],
  ports: [pPrompt({ min: 1 }), imgs((p) => (p.model_type === "a2e-v3" ? 16 : p.model_type === "zimage" ? 0 : 2))],
  build: (p, i, c) => ({
    prompt: c.prompt, model_type: p.model_type, input_images: i.images, max_images: p.max_images,
    ...(p.model_type === "a2e-v3"
      ? { aspect_ratio: p.aspect_ratio, resolution: p.resolution || "1080P" }
      : { width: Number(p.width), height: Number(p.height), resolution: p.resolution || "1K" }),
  }),
});

/** Seedream 4.5 / 5.0 / 5.0 Pro / 5.5 all take 2,500. */
const SEEDREAM_LIMITS: TextLimit[] = [{ key: "prompt", max: 2500, source: "Seedream" }];

const seedream = base({
  id: "seedream", name: "Seedream", group: "ByteDance", desc: "Seedream 4.5 / 5.0 / 5.0 Pro / 5.5 — edit, composition and layer decomposition.",
  badge: "5.5", endpoint: "/v1/userText2Image/start", detail: (id) => `/v1/userText2Image/${id}`,
  textLimits: SEEDREAM_LIMITS,
  fields: [
    sel("model_version", "Version", A("4.5", "5.0", "5.0-pro", "5.5"), "5.5"),
    sel("aspect_ratio", "Aspect ratio", A("1:1", "4:3", "3:4", "16:9", "9:16", "2:3", "3:2", "21:9"), "1:1"),
    // 5.5 sells 1K / 1.5K / 2K rows, 5.0 Pro only 1K / 2K, and 4.5 / 5.0 bill the flat base
    // seedream row at any resolution — so every option maps to a published catalog key.
    sel("resolution", "Resolution", (p) => (p.model_version === "5.5" ? A("1K", "1.5K", "2K") : p.model_version === "5.0-pro" ? A("1K", "2K") : A("auto", "1K", "2K", "3K", "4K")), "2K"),
    sld("max_images", "Outputs", 1, (p) => (p.model_version === "5.5" ? 9 : 8), 1),
    sel("background", "Background", A("auto", "opaque", "transparent"), "auto", { show: (p) => p.model_version === "5.5" && !p.layers }),
    sel("output_format", "Format", A("png", "jpeg"), "png", { show: (p) => p.model_version === "5.5" }),
    tog("layers", "Layer decomposition", false, { show: (p) => p.model_version === "5.5", hint: "Needs exactly 1 input image" }),
    sld("layer_max", "Max layers", 2, 100, 5, { show: (p) => p.model_version === "5.5" && p.layers }),
    tog("text_recognition", "Editable text meta", false, { adv: true, show: (p) => p.model_version === "5.5" && p.layers }),
  ],
  ports: [pPrompt({ min: 1 }), imgs((p) => (p.model_version === "5.5" || p.model_version === "5.0-pro" ? 14 : 2))],
  build: (p, i, c) => ({
    prompt: c.prompt, model_type: "seedream", model_version: p.model_version, input_images: i.images, aspect_ratio: p.aspect_ratio, resolution: p.resolution, max_images: p.max_images,
    background: p.model_version === "5.5" && !p.layers && p.background !== "auto" ? p.background : undefined, output_format: p.model_version === "5.5" ? p.output_format : undefined,
    layer_decomposition_options: p.model_version === "5.5" && p.layers ? { max_images: p.layer_max, text_recognition: !!p.text_recognition } : undefined,
  }),
});

const nano = base({
  id: "nano-banana", name: "Nano Banana", group: "Google", desc: "Gemini image models: Nano Banana, Pro, 2, 2.1, 2 Lite and 3 — including layer decomposition, up to 8K.",
  badge: "Pro · 3", endpoint: "/v1/userNanoBanana/start", detail: (id) => `/v1/userNanoBanana/detail/${id}`,
  // Cheap.dev's OpenAPI documents 20,000 characters for 2.1 and 3, 2,000 for the other models.
  textLimits: perModel("model", {
    "nano-banana": 2000,
    "nano-banana-pro": 2000,
    "nano-banana-2": 2000,
    "nano-banana-2-lite": 2000,
    "nano-banana-2-1": 20000,
    "nano-banana-3": 20000,
    "nano-banana-3-layer-decomposition": 2000,
  }, "Nano Banana"),
  fields: [
    sel("model", "Model", o(
      ["nano-banana-pro", "Nano Banana Pro"],
      ["nano-banana-2-1", "Nano Banana 2.1"],
      ["nano-banana-2", "Nano Banana 2"],
      ["nano-banana-2-lite", "Nano Banana 2 Lite"],
      ["nano-banana-3", "Nano Banana 3"],
      ["nano-banana-3-layer-decomposition", "Nano Banana 3 · Layer decomposition"],
      ["nano-banana", "Nano Banana"],
    ), "nano-banana-pro", { full: true }),
    sel("aspect_ratio", "Aspect ratio", (p) => p.model === "nano-banana-3-layer-decomposition"
      ? A("auto")
      : A("auto", "16:9", "1:1", "9:16", "4:3", "3:4", "2:3", "3:2", "4:5", "5:4", "21:9", ...(["nano-banana-2-1", "nano-banana-3"].includes(p.model) ? ["1:4", "4:1", "1:8", "8:1"] : [])), "auto"),
    sel("image_size", "Size", (p) => {
      if (p.model === "nano-banana-2-lite") return o("1K");
      return o("1K", ["2K", "2K"], ["4K", "4K"], ...(["nano-banana-3", "nano-banana-3-layer-decomposition"].includes(p.model) ? [["8K", "8K"] as [string, string]] : []));
    }, "1K", { show: (p) => p.model !== "nano-banana" }),
    sel("num_layers", "Output layers", o("3", "4", "5", "6"), "4", {
      show: (p) => p.model === "nano-banana-3-layer-decomposition",
      hint: "Requires exactly one JPEG or PNG source image. Includes the background; Cheap.dev bills the requested layer count even if fewer layers are returned.",
    }),
    sel("background", "Background", A("auto", "transparent", "opaque"), "auto", { show: (p) => p.model === "nano-banana-3" }),
    tog("google_search", "Google Search grounding", false, { show: (p) => p.model === "nano-banana-2", adv: true }),
  ],
  ports: [
    pPrompt({ min: (p) => p.model === "nano-banana-3-layer-decomposition" ? 0 : 1 }),
    pImg("images", "Input images", (p) => p.model === "nano-banana-3-layer-decomposition" ? 1 : (["nano-banana-pro", "nano-banana-2", "nano-banana-3"].includes(p.model) ? 14 : p.model === "nano-banana-2-1" ? 10 : 10), {
      min: (p) => p.model === "nano-banana-3-layer-decomposition" ? 1 : 0,
    }),
  ],
  build: (p, i, c) => ({
    prompt: c.prompt, model: p.model, input_images: i.images,
    aspect_ratio: p.model === "nano-banana-3-layer-decomposition" ? "auto" : p.aspect_ratio,
    image_size: p.model !== "nano-banana" ? (p.model === "nano-banana-2-lite" ? "1K" : p.image_size) : undefined,
    background: p.model === "nano-banana-3" ? p.background : undefined,
    num_layers: p.model === "nano-banana-3-layer-decomposition" ? Number(p.num_layers) : undefined,
    google_search: p.model === "nano-banana-2" ? !!p.google_search : undefined,
  }),
});

const gpt = base({
  id: "gpt-image", name: "GPT Image", group: "OpenAI", desc: "GPT Image 1.5 / 2 / 2.5 / 2.6 (Flare, Sunburst, Economy). Up to 16 input images.",
  badge: "16 refs", endpoint: "/v1/userGptImage/start", detail: (id) => `/v1/userGptImage/detail/${id}`,
  // 3,000 on 1.5 and 2, 20,000 on all 2.5 variants, 32,000 on all 2.6 variants. Flare, Sunburst and
  // Economy are quality tiers of 2.6, not different prompt budgets.
  textLimits: perModel("model", {
    "gpt-image-1.5": 3000,
    "gpt-image-2": 3000,
    "gpt-image-2.5-flare": 20000,
    "gpt-image-2.5-sunburst": 20000,
    "gpt-image-2.6-flare": 32000,
    "gpt-image-2.6-sunburst": 32000,
    "gpt-image-2.6-economy": 32000,
  }, "GPT Image"),
  fields: [
    sel("model", "Model", o("gpt-image-1.5", "gpt-image-2", "gpt-image-2.5-flare", "gpt-image-2.5-sunburst", "gpt-image-2.6-flare", "gpt-image-2.6-sunburst", "gpt-image-2.6-economy"), "gpt-image-2.6-flare", { full: true }),
    sel("aspect_ratio", "Aspect ratio", A("auto", "1:1", "9:16", "16:9", "4:3", "3:4", "3:2", "2:3", "21:9", "9:21", "5:4", "4:5", "2:1", "1:2", "3:1", "1:3"), "1:1"),
    // Cheap.dev publishes only gpt_image_2_6_economy_1k; the other tiers sell 1K / 2K / 4K rows.
    sel("resolution", "Resolution", (p) => p.model === "gpt-image-2.6-economy" ? A("1K") : A("1K", "2K", "4K"), "1K", { show: (p) => p.model !== "gpt-image-1.5" }),
    sel("quality", "Quality", (p) => (p.model === "gpt-image-1.5" ? A("medium", "high") : A("auto", "low", "medium", "high", "xhigh", "max")), "medium", { show: (p) => p.model !== "gpt-image-2.6-economy" }),
    sel("output_format", "Format", A("png", "jpeg", "webp", "gif", "svg"), "png", { adv: true }),
    sel("background", "Background", A("auto", "opaque", "transparent"), "auto", { adv: true, show: (p) => /2\.[56]/.test(p.model) }),
  ],
  ports: [pPrompt({ min: 1 }), imgs(() => 16)],
  build: (p, i, c) => ({
    prompt: c.prompt, model: p.model, input_images: i.images, aspect_ratio: p.aspect_ratio, resolution: p.model !== "gpt-image-1.5" ? p.resolution : undefined,
    quality: p.model !== "gpt-image-2.6-economy" ? p.quality : undefined, output_format: p.output_format, background: /2\.[56]/.test(p.model) ? p.background : undefined,
  }),
});

// Wan's prompt cap is shared by every Wan model; the number lives in `video.ts` with the rest of the
// group so the two files cannot disagree about it.
const wan26Img = base({
  id: "wan-2.6-image", name: "Wan 2.6 Image", group: "Wan", desc: "Wan 2.6 text-to-image and edit with up to 4 input images.",
  endpoint: "/v1/userWan26Image/start", detail: (id) => `/v1/userWan26Image/detail/${id}`,
  textLimits: WAN_IMAGE_LIMITS,
  fields: [
    sel("aspect_ratio", "Aspect ratio", A("1:1", "3:2", "2:3", "4:3", "3:4", "16:9", "9:16", "21:9"), "1:1"),
    tog("prompt_extend", "Smart prompt rewrite", true),
  ],
  ports: [pPrompt({ min: 1 }), imgs(() => 4)],
  build: (p, i, c) => ({ prompt: c.prompt, input_images: i.images, aspect_ratio: p.aspect_ratio, prompt_extend: !!p.prompt_extend }),
});

const wan27Img = base({
  id: "wan-2.7-image", name: "Wan 2.7 Image", group: "Wan", desc: "Wan 2.7 Image / Pro, up to 9 input images.",
  badge: "9 refs", endpoint: "/v1/userWan27Image/start", detail: (id) => `/v1/userWan27Image/detail/${id}`,
  textLimits: WAN_IMAGE_LIMITS,
  fields: [
    sel("model", "Model", o(["wan2.7-image", "Wan 2.7 Image"], ["wan2.7-image-pro", "Wan 2.7 Image Pro"]), "wan2.7-image"),
    sel("aspect_ratio", "Aspect ratio", A("1:1", "3:2", "2:3", "4:3", "3:4", "16:9", "9:16", "21:9"), "1:1"),
  ],
  ports: [pPrompt({ min: 1 }), imgs(() => 9)],
  build: (p, i, c) => ({ prompt: c.prompt, model: p.model, input_images: i.images, aspect_ratio: p.aspect_ratio }),
});

// Qwen's API takes a pixel size ("W*H") instead of a resolution tier, so the shared aspect +
// resolution controls are mapped back to the exact size strings. 2K has no 21:9 entry — that ratio
// only exists in the 1K ladder — which is why the aspect options are keyed by resolution.
const QWEN_SIZES: Record<string, Record<string, string>> = {
  "1K": { "1:1": "1024*1024", "3:2": "1328*880", "2:3": "880*1328", "4:3": "1152*864", "3:4": "864*1152", "16:9": "1280*720", "9:16": "720*1280", "21:9": "1512*648" },
  "2K": { "1:1": "2048*2048", "3:2": "2048*1365", "2:3": "1365*2048", "4:3": "2048*1536", "3:4": "1536*2048", "16:9": "2048*1152", "9:16": "1152*2048" },
};
const qwen = base({
  id: "qwen-image", name: "Qwen Image", group: "Alibaba", desc: "Qwen Image 2.0 / 3.0 and Pro (3.0 Pro up to 2K). Edit with reference images.",
  endpoint: "/v1/userQwen2Image/start", detail: (id) => `/v1/userQwen2Image/detail/${id}`,
  // Qwen Image 2.0 / 2.0 Pro / 3.0 / 3.0 Pro all take 1,000.
  textLimits: [{ key: "prompt", max: 1000, source: "Qwen" }],
  fields: [
    sel("model", "Model", A("qwen-image-2.0", "qwen-image-2.0-pro", "qwen-image-3.0", "qwen-image-3.0-pro"), "qwen-image-3.0", { full: true }),
    // Cheap.dev prices 3.0 Pro as qwen3_image_pro_1k / _2k and caps every other Qwen at 1K, so the
    // tier control matches the published rows instead of exposing raw pixel sizes.
    sel("resolution", "Resolution", (p) => p.model === "qwen-image-3.0-pro" ? A("1K", "2K") : A("1K"), "1K"),
    sel("aspect_ratio", "Aspect ratio", (p) => A(...Object.keys(QWEN_SIZES[p.resolution === "2K" ? "2K" : "1K"])), "1:1"),
    tog("prompt_extend", "Prompt extend", true),
  ],
  ports: [pPrompt({ min: 1 }), imgs(() => 5)],
  build: (p, i, c) => ({
    prompt: c.prompt, model: p.model, input_images: i.images,
    size: QWEN_SIZES[p.resolution === "2K" ? "2K" : "1K"]?.[p.aspect_ratio] ?? QWEN_SIZES["1K"]["1:1"],
    prompt_extend: !!p.prompt_extend,
  }),
});

const flux = base({
  id: "flux", name: "Flux 2 / Flux 3 Klein", group: "Black Forest Labs", desc: "Flux 2 Pro (8 refs) and Flux 3 Klein (10 refs, up to 4K).",
  badge: "10 refs", endpoint: "/v1/userFlux2/start", detail: (id) => `/v1/userFlux2/detail/${id}`,
  // Flux 2 Pro takes 2,000; Flux 3 (Klein) takes 5,000.
  textLimits: perModel("model", { "flux-2-pro": 2000, "flux-3-klein": 5000 }, "Flux"),
  fields: [
    sel("model", "Model", o(["flux-2-pro", "Flux 2 Pro"], ["flux-3-klein", "Flux 3 Klein"]), "flux-3-klein"),
    sel("aspect_ratio", "Aspect ratio", (p) => A("auto", "1:1", "16:9", "9:16", "4:3", "3:4", "2:3", "3:2", "21:9", "9:21", ...(p.model === "flux-2-pro" ? ["custom", "match_input_image"] : [])), "9:16"),
    // Cheap.dev's catalog stops at flux2_1k / flux2_2k, so Flux 2 Pro only offers the tiers that
    // have published rows; Flux 3 Klein keeps the API's full ladder (it has no price row at all).
    sel("resolution", "Resolution", (p) => p.model === "flux-2-pro" ? A("1K", "2K") : A("1K", "2K", "4K"), "1K"),
  ],
  ports: [pPrompt({ min: 1 }), imgs((p) => (p.model === "flux-3-klein" ? 10 : 8))],
  build: (p, i, c) => ({ prompt: c.prompt, model: p.model, input_images: i.images, aspect_ratio: p.aspect_ratio, resolution: p.resolution }),
});

const grokImg = base({
  id: "grok-image", name: "Grok Imagine Image", group: "xAI", desc: "Grok Imagine Image 2.0 — generate or edit with up to 5 references.",
  endpoint: "/v1/userGrokImage/start", detail: (id) => `/v1/userGrokImage/detail/${id}`,
  textLimits: [{ key: "prompt", max: 8000, source: "Grok Image" }],
  fields: [sel("aspect_ratio", "Aspect ratio", (_p) => A("auto", "1:1", "2:3", "3:2", "16:9", "9:16"), "1:1")],
  ports: [pPrompt({ min: 1 }), imgs(() => 5)],
  build: (p, i, c) => ({ prompt: c.prompt, input_images: i.images, aspect_ratio: p.aspect_ratio === "auto" && !i.images.length ? "1:1" : p.aspect_ratio }),
});

const klingImg = base({
  id: "kling-image", name: "Kling Image", group: "Kling", desc: "Kling Image 3.0 / 4.0: single, series, ecommerce & webpage long images.",
  badge: "10 refs", endpoint: "/v1/userKlingImage/start", detail: (id) => `/v1/userKlingImage/detail/${id}`,
  // Kling Image 3.0 takes 2,000; 4.0 takes 50,000.
  textLimits: perModel("model", { "kling-image-3.0": 2000, "kling-image-4.0": 50000 }, "Kling Image"),
  fields: [
    sel("model", "Model", A("kling-image-3.0", "kling-image-4.0"), "kling-image-4.0", { full: true }),
    sel("output_type", "Output", o(["single", "Independent images"], ["series", "Connected series"], ["ecommerce", "Ecommerce long image"], ["webpage", "Webpage long image"]), "single", { show: (p) => p.model === "kling-image-4.0", full: true }),
    sel("aspect_ratio", "Aspect ratio", A("auto", "1:1", "16:9", "9:16", "4:3", "3:4", "2:3", "3:2", "21:9"), "auto", { show: (p) => p.model === "kling-image-3.0" || ["single", "series"].includes(p.output_type) }),
    sel("resolution", "Resolution", (p) => (p.model === "kling-image-3.0" ? A("1k", "2k") : ["ecommerce", "webpage"].includes(p.output_type) ? A("1k", "2k") : A("2k", "4k", "8k")), "2k"),
    sld("n", "Images", 1, 9, 1, { show: (p) => p.model === "kling-image-3.0" || p.output_type === "single" }),
    sld("series_amount", "Series length", 2, 10, 4, { show: (p) => p.model === "kling-image-4.0" && p.output_type === "series" }),
    sel("length", "Length", A("short", "medium", "long"), "medium", { show: (p) => p.output_type === "ecommerce" }),
    sel("webpage_reference_type", "First ref role", A("subject_refer_image", "style_refer_image"), "subject_refer_image", { show: (p) => p.output_type === "webpage" }),
  ],
  ports: [pPrompt({ min: 1 }), imgs((p) => (p.model === "kling-image-3.0" ? 1 : p.output_type === "ecommerce" ? 3 : p.output_type === "webpage" ? 2 : 10))],
  build: (p, i, c) => {
    const v4 = p.model === "kling-image-4.0";
    const ot = v4 ? p.output_type : "single";
    const long = ot === "ecommerce" || ot === "webpage";
    return {
      prompt: c.prompt, model: p.model, input_images: i.images, aspect_ratio: long ? undefined : p.aspect_ratio, resolution: p.resolution,
      n: ot === "single" ? p.n : 1, output_type: v4 ? ot : undefined, series_amount: ot === "series" ? p.series_amount : undefined,
      length: ot === "ecommerce" ? p.length : undefined, webpage_reference_type: ot === "webpage" ? p.webpage_reference_type : undefined,
    };
  },
});

const bgRemove: ModelDef = {
  id: "bg-removal", name: "Background Removal", group: "Image tools", kind: "image", out: ["image"],
  desc: "Remove the background of any subject (transparent PNG, generative edit).",
  endpoint: "/v1/imageBackgroundRemoval/start", detail: (id) => `/v1/userGptImage/detail/${id}`,
  fields: [sel("resolution", "Resolution", A("1K", "2K", "4K"), "1K")],
  ports: [pImg("image", "Image", 1, { min: 1 })],
  build: (p, i) => ({ image_url: i.image[0], resolution: p.resolution }),
};

export const IMAGE_MODELS: ModelDef[] = [a2eImage, seedream, nano, gpt, wan26Img, wan27Img, qwen, flux, grokImg, klingImg, bgRemove];
