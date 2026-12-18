import type { ModelDef } from "../types";
import { area, num, o, pAud, pImg, pPrompt, pVid, sel, sld, tog, txt } from "./helpers";

const first = (a?: string[]) => (a && a.length ? a[0] : undefined);
const A = (...r: string[]) => o(...r);

/* ───────────────────────── Audio ───────────────────────── */
const tts: ModelDef = {
  id: "tts", name: "Text to Speech", group: "Audio", kind: "audio", out: ["audio"], named: false,
  desc: "A2E system voices or your cloned voice. Synchronous.",
  endpoint: "/v1/video/send_tts",
  sync: (res) => [{ type: "audio", url: typeof res.data === "string" ? res.data : res.data?.url ?? res.data?.audio_url }],
  fields: [
    { key: "tts_id", label: "System voice", type: "voice", def: "", full: true },
    txt("user_voice_id", "…or cloned voice ID", { full: true, hint: "Used only when no system voice is chosen" }),
    sel("country", "Language", A("en", "zh", "ja", "ko", "es", "fr", "de", "pt", "it", "ru", "ar", "hi", "id", "th", "vi", "tr"), "en"),
    txt("region", "Region", { def: "US" }),
    sld("speechRate", "Speed", 0.5, 2, 1, { step: 0.1, unit: "×" }),
  ],
  // The text goes out as `msg`, not `prompt` — a limit keyed the usual way would never fire here.
  textLimits: [{ key: "msg", max: 1000, source: "A2E TTS" }],
  ports: [pPrompt({ label: "Text to speak", textKey: "msg", min: 1 })],
  validate: (p) => (!p.tts_id && !p.user_voice_id ? "Choose a voice (load voices or paste a voice ID)." : undefined),
  build: (p, _i, c) => ({
    msg: c.prompt, tts_id: p.tts_id || undefined, user_voice_id: p.tts_id ? undefined : p.user_voice_id || undefined,
    country: p.country, region: p.region, speechRate: Number(p.speechRate),
  }),
};

const seedAudio: ModelDef = {
  id: "seed-audio", name: "Seed Audio", group: "Audio", kind: "audio", out: ["audio", "video"], named: false, badge: "1.0 · 1.5",
  desc: "ByteDance Seed Audio: generate speech/sfx, video dubbing (30 languages), source separation.",
  endpoint: "/v1/seedAudio/start", detail: (id) => `/v1/seedAudio/${id}`,
  /**
   * Seed Audio 1.0 takes 1,000 characters, 1.5 takes 10,000 — and the body key is `text_prompt`.
   *
   * Dubbing gets no limit because it sends no prompt: the builder blanks `text_prompt` for that mode
   * and the empty string does not survive the body cleanup, so the request carries no text to measure.
   * Separate-stems still sends the text, so it is checked like generate.
   *
   * Dubbing is a 1.5-only mode, so a 1.0 node set to it is normalised back to generate — 1,000 there.
   */
  textLimits: (p) =>
    p.mode === "dubbing"
      ? []
      : [{ key: "text_prompt", max: p.model_version === "seed-audio-1.0" ? 1000 : 10000, source: "Seed Audio" }],
  fields: [
    sel("model_version", "Model", A("seed-audio-1.0", "seed-audio-1.5"), "seed-audio-1.5"),
    sel("mode", "Mode", (p) => (p.model_version === "seed-audio-1.5" ? o(["generate", "Generate"], ["dubbing", "Video dubbing"], ["separate", "Separate stems"]) : o(["generate", "Generate"])), "generate"),
    sel("target_language", "Target language", A("en", "zh", "ja", "ko", "de", "fr", "pt-BR", "th", "id", "vi", "ms", "fil", "it", "ru", "nl", "pl", "tr", "sv", "es-ES", "es-MX", "ar", "pt-PT", "fi", "da", "no", "cs", "hu", "el", "ro", "hi"), "en", { show: (p) => p.mode === "dubbing" }),
    sel("dialogue_enhancement", "Dialogue enhancement", A("off", "low", "medium", "high"), "off", { show: (p) => p.mode === "dubbing", adv: true }),
    txt("speakers", "Speaker IDs (1.0)", { full: true, show: (p) => p.mode === "generate" && p.model_version === "seed-audio-1.0", hint: "Comma separated, up to 3 with audio refs" }),
    area("performance_direction", "Performance direction", { adv: true, show: (p) => p.mode === "generate" }),
    sld("speech_rate", "Speech rate", -50, 100, 0, { adv: true, show: (p) => p.mode === "generate" }),
    sld("loudness_rate", "Loudness", -50, 100, 0, { adv: true, show: (p) => p.mode === "generate" }),
    sld("pitch_rate", "Pitch", -12, 12, 0, { adv: true, show: (p) => p.mode === "generate" }),
  ],
  ports: [
    pPrompt({ label: "Text prompt", textKey: "prompt", show: (p) => p.mode !== "dubbing", min: 1 }),
    pImg("refImage", "Reference image", 1, { show: (p) => p.mode === "generate" }),
    pAud("refAudios", "Reference audio", (p) => (p.model_version === "seed-audio-1.5" ? 6 : 3), { show: (p) => p.mode === "generate" }),
    pVid("refVideo", "Reference video", 1, { show: (p) => p.mode === "generate" && p.model_version === "seed-audio-1.5" }),
    pVid("dubVideo", "Video to dub", 1, { show: (p) => p.mode === "dubbing", min: 1 }),
    pAud("sepAudio", "Audio to separate", 1, { show: (p) => p.mode === "separate", min: 1 }),
  ],
  build: (p, i, c) => {
    const refs: any[] = [];
    if (p.mode === "generate") {
      i.refImage.forEach((image_url) => refs.push({ image_url }));
      i.refAudios.forEach((audio_url) => refs.push({ audio_url }));
      i.refVideo.forEach((video_url) => refs.push({ video_url }));
      String(p.speakers || "").split(/[,\s]+/).filter(Boolean).forEach((speaker) => refs.push({ speaker }));
    }
    if (p.mode === "dubbing") i.dubVideo.forEach((video_url) => refs.push({ video_url }));
    if (p.mode === "separate") i.sepAudio.forEach((audio_url) => refs.push({ audio_url }));
    const b: Record<string, any> = { model_version: p.model_version, mode: p.mode, text_prompt: p.mode === "dubbing" ? "" : c.prompt, references: refs };
    if (p.mode === "dubbing") { b.target_language = p.target_language; if (p.dialogue_enhancement !== "off") b.dubbing_config = { dialogue_enhancement: p.dialogue_enhancement }; }
    if (p.mode === "generate") {
      b.performance_direction = p.performance_direction;
      b.audio_config = { speech_rate: Number(p.speech_rate), loudness_rate: Number(p.loudness_rate), pitch_rate: Number(p.pitch_rate) };
    }
    return b;
  },
};

const thinkSound: ModelDef = {
  id: "think-sound", name: "ThinkSound", group: "Audio", kind: "audio", out: ["audio"], named: false,
  desc: "Generate ambient sound and background audio that matches a source video.",
  endpoint: "/v1/thinkSound/start", detail: (id) => `/v1/thinkSound/${id}`,
  fields: [
    area("caption", "Sound caption", { hint: "Optional brief description of the audio to create." }),
    area("cot_description", "Sound design direction", { hint: "Optional detailed direction for the sound generation." }),
    num("seed", "Seed", "", { adv: true, hint: "Optional seed for reproducible results." }),
  ],
  ports: [pVid("video", "Source video", 1, { min: 1 })],
  build: (_p, i) => ({
    video_url: first(i.video),
    caption: _p.caption || undefined,
    cot_description: _p.cot_description || undefined,
    seed: _p.seed === "" || _p.seed == null ? undefined : Number(_p.seed),
  }),
};

const SUNO_OPS = o(["generate", "Generate song"], ["lyrics", "Generate lyrics"], ["boost_style", "Boost style text"], ["upload_cover", "Cover uploaded audio"], ["upload_extend", "Extend uploaded audio"]);
const suno: ModelDef = {
  id: "suno", name: "Suno Music", group: "Audio", kind: "audio", out: ["audio", "text"], badge: "V6",
  desc: "Suno V6: songs, lyrics, style boost, cover & extend uploaded audio.",
  endpoint: "/v1/suno/start", detail: (id) => `/v1/suno/${id}`,
  textResult: (d) => (d.operation === "lyrics" || d.operation === "boost_style") && d.result ? (typeof d.result === "string" ? d.result : JSON.stringify(d.result, null, 2)) : undefined,
  fields: [
    sel("operation", "Operation", SUNO_OPS, "generate", { full: true }),
    sel("model", "Model", A("V6", "V6_MINI", "V6_WILD"), "V6", { show: (p) => p.operation === "generate" || p.operation.startsWith("upload_") }),
    tog("custom_mode", "Custom mode", false, { show: (p) => p.operation === "generate" || p.operation.startsWith("upload_") }),
    tog("instrumental", "Instrumental", false, { show: (p) => p.operation === "generate" || p.operation.startsWith("upload_") }),
    txt("title", "Title", { show: (p) => p.custom_mode && (p.operation === "generate" || p.operation.startsWith("upload_")), full: true }),
    txt("style", "Style tags", { show: (p) => p.custom_mode && (p.operation === "generate" || p.operation.startsWith("upload_")), full: true, placeholder: "lofi, warm, female vocals" }),
    sel("vocal_gender", "Vocals", o(["", "Auto"], ["m", "Male"], ["f", "Female"]), "", { adv: true }),
    sld("style_weight", "Style weight", 0, 1, 0.5, { step: 0.05, adv: true }),
    sld("weirdness_constraint", "Weirdness", 0, 1, 0.5, { step: 0.05, adv: true }),
  ],
  ports: [
    pPrompt({ label: "Prompt / lyrics", min: 1, hint: "Custom mode: lyrics. Otherwise a song description." }),
    pAud("audio", "Audio", (p) => (p.operation === "generate" ? 10 : 1), { show: (p) => p.operation === "generate" || p.operation.startsWith("upload_"), min: (p) => (p.operation.startsWith("upload_") ? 1 : 0) }),
  ],
  build: (p, i, c) => {
    const op = p.operation as string;
    const input: Record<string, any> = {};
    if (op === "lyrics") input.prompt = c.prompt;
    else if (op === "boost_style") input.content = c.prompt;
    else {
      Object.assign(input, { custom_mode: !!p.custom_mode, instrumental: !!p.instrumental, model: p.model, prompt: c.prompt, vocal_gender: p.vocal_gender || undefined, style_weight: Number(p.style_weight), weirdness_constraint: Number(p.weirdness_constraint) });
      if (p.custom_mode) { input.title = p.title; input.style = p.style; }
      if (op === "generate" && !p.custom_mode && i.audio.length) input.audio_urls = i.audio;
      if (op.startsWith("upload_")) input.upload_url = first(i.audio);
    }
    return { operation: op, input };
  },
};

/* ───────────────────────── Tools ───────────────────────── */
const tool = (m: Partial<ModelDef> & Pick<ModelDef, "id" | "name" | "desc" | "endpoint" | "detail" | "fields" | "ports" | "build" | "out">): ModelDef => ({
  kind: "tool", group: "Tools", ...m,
});

const upscale = tool({
  id: "upscale", name: "AI Upscale", out: ["image", "video"], desc: "Upscale images (×1–×8) or videos (up to 4K).",
  endpoint: "/v1/userUpscale/start", detail: (id) => `/v1/userUpscale/${id}`,
  fields: [
    sel("model_version", "Engine", o(["v1", "V1 (image + video ≤15s)"], ["v2", "V2 (video, 60s)"], ["kie_image", "Image enhance"]), "v1", { full: true }),
    sel("upscale_factor", "Factor", A("1", "2", "4", "8"), "2", { show: (p) => p.model_version === "kie_image" }),
    sel("mediakit_resolution", "Target", A("1080p", "2k", "4k"), "1080p", { show: (p) => p.model_version === "v2" }),
  ],
  ports: [{ id: "source", type: ["image", "video"], label: "Source image / video", max: 1, min: 1 }],
  build: (p, i) => ({ source_url: first(i.source), model_version: p.model_version, upscale_factor: p.model_version === "kie_image" ? Number(p.upscale_factor) : undefined, mediakit_resolution: p.model_version === "v2" ? p.mediakit_resolution : undefined }),
});

const captionRemoval = tool({
  id: "caption-removal", name: "Caption Removal", out: ["video"], desc: "Erase burned-in subtitles and captions from video.",
  endpoint: "/v1/userCaptionRemoval/start", detail: (id) => `/v1/userCaptionRemoval/${id}`, fields: [],
  ports: [pVid("video", "Source video", 1, { min: 1 })], build: (_p, i) => ({ source_url: first(i.video) }),
});

const talkingPhoto = tool({
  id: "talking-photo", name: "Talking Photo", out: ["video"], desc: "Animate a portrait with speech audio. v2 = OmniHuman 2.0 (4–300s).",
  badge: "OmniHuman", endpoint: "/v1/talkingPhoto/start", detail: (id) => `/v1/talkingPhoto/${id}`,
  fields: [sel("product_version", "Version", o(["v1", "v1"], ["v2", "v2 · OmniHuman 2.0"]), "v1"), sld("duration", "Fallback duration", 1, 300, 5, { unit: "s", adv: true })],
  textLimits: (p) =>
    p.product_version === "v1"
      ? [{ key: "prompt", max: 500, source: "Talking Photo v1" }]
      : [{ key: "prompt", max: 500, source: "Talking Photo v2" }],
  ports: [pPrompt({ label: "Prompt", hint: "v1 requires a prompt; optional for v2" }), pImg("image", "Portrait", 1, { min: 1 }), pAud("audio", "Speech audio", 1, { min: 1, hint: "Wire a Text to Speech node here" })],
  build: (p, i, c) => ({ image_url: first(i.image), audio_url: first(i.audio), product_version: p.product_version, duration: p.duration, prompt: c.prompt || (p.product_version === "v1" ? "natural talking, subtle head movement" : undefined) }),
});

const talkingVideo = tool({
  id: "talking-video", name: "Talking Video", out: ["video"], desc: "Lip-sync an existing video to new audio.",
  endpoint: "/v1/talkingVideo/start", detail: (id) => `/v1/talkingVideo/${id}`,
  fields: [sld("duration", "Fallback duration", 1, 300, 5, { unit: "s", adv: true })],
  textLimits: [{ key: "prompt", max: 500, source: "Talking Video" }],
  ports: [pPrompt({ label: "Prompt" }), pVid("video", "Source video", 1, { min: 1 }), pAud("audio", "Speech audio", 1, { min: 1 })],
  build: (p, i, c) => ({ video_url: first(i.video), audio_url: first(i.audio), duration: p.duration, prompt: c.prompt || "natural talking" }),
});

const motionTransfer = tool({
  id: "motion-transfer", name: "Motion Transfer", out: ["video"], desc: "Drive a still image with the motion of a control video.",
  endpoint: "/v1/motionTransfer/start", detail: (id) => `/v1/motionTransfer/${id}`,
  fields: [num("timeout", "Timeout (s)", 300, { adv: true })],
  // The positive prompt goes out as `positive_prompt`, not `prompt` — keyed the usual way, this limit
  // would have been shown and never applied.
  textLimits: [
    { key: "positive_prompt", max: 200, source: "Motion Transfer" },
  ],
  ports: [pPrompt({ label: "Positive prompt" }), pImg("image", "Reference image", 1, { min: 1 }), pVid("video", "Control video", 1, { min: 1 })],
  build: (p, i, c) => ({ image_url: first(i.image), video_url: first(i.video), positive_prompt: c.prompt, timeout: Number(p.timeout) }),
});

const productAvatar = tool({
  id: "product-avatar", name: "Product Avatar", out: ["image"], desc: "Place a product into a person photo at a chosen position.",
  endpoint: "/v1/productAvatar/start", detail: (id) => `/v1/productAvatar/${id}`,
  fields: [num("x", "X (px)", 0), num("y", "Y (px)", 0), num("scale", "Scale", 1, { step: 0.1 }), num("rotation", "Rotation °", 0), num("timeout", "Timeout (s)", 120, { adv: true })],
  // The optional extra prompt is capped at 200 characters.
  textLimits: [{ key: "prompt", max: 200, source: "Product Avatar" }],
  ports: [pPrompt({ label: "Extra prompt" }), pImg("product", "Product", 1, { min: 1 }), pImg("person", "Person", 1, { min: 1 })],
  build: async (p, i, c) => {
    const sz = await c.imageSize(first(i.product) as string);
    const scale = Number(p.scale) || 1;
    return { image_urls: [first(i.product), first(i.person)], product_rect: { x: Number(p.x), y: Number(p.y), width: Math.round(sz.w * scale), height: Math.round(sz.h * scale), rotation: Number(p.rotation), scale }, prompt: c.prompt, timeout: Number(p.timeout) };
  },
});

/**
 * Recast-class likeness swaps, restored to the product on the owner's explicit call (2026-12-16),
 * overriding the 2026-12-05 Paddle AUP removal for actor swap and head swap. The ids stay camelCase
 * because `scripts/safe-gate-loader.cjs` keys on them: the sale's safe build still fails closed on
 * all four likeness ids, so the bundle a payment processor reviews never contains these definitions.
 */
const actorSwap = tool({
  id: "actorSwap", name: "Actor Swap", out: ["video"], badge: "Recast",
  desc: "Swap the person in a control video for the actor in a reference photo, keeping motion and scene.",
  endpoint: "/v1/actorSwap/start", detail: (id) => `/v1/actorSwap/${id}`,
  fields: [
    sel("model_version", "Version", o(["v1", "V1 · classic swap"], [ "v2", "V2 · character swap"]), "v1"),
    // V2 ignores negative_prompt outright and defaults its own character-swap prompt.
    area("negative_prompt", "Negative prompt (V1 only)", { show: (p) => p.model_version === "v1", adv: true, hint: "V2 ignores this field" }),
    num("timeout", "Timeout (s)", 300, { adv: true }),
  ],
  ports: [
    pPrompt({ min: (p) => (p.model_version === "v1" ? 1 : 0), hint: "V1 requires one; V2 falls back to its character-swap prompt" }),
    pImg("image", "Reference actor", 1, { min: 1 }),
    pVid("video", "Control video", 1, { min: 1 }),
  ],
  build: (p, i, c) => ({
    image_url: first(i.image),
    video_url: first(i.video),
    model_version: p.model_version,
    prompt: c.prompt || undefined,
    negative_prompt: p.model_version === "v1" ? p.negative_prompt || undefined : undefined,
    timeout: Number(p.timeout),
  }),
});

const headSwap = tool({
  id: "headSwap", name: "Head Swap", out: ["image", "video"], badge: "Recast",
  desc: "Transplant a source head onto a photo, or onto a video of up to 15 seconds.",
  endpoint: "/v1/headSwap/start", detail: (id) => `/v1/headSwap/${id}`,
  fields: [],
  ports: [
    pImg("image", "Source head", 1, { min: 1 }),
    // One port for both outcomes: a photo target bills per use, a video target per second.
    { id: "target", type: ["image", "video"], label: "Target photo or video (≤15s)", max: 1, min: 1 },
  ],
  build: (_p, i) => ({ image_url: first(i.image), target_image_url: first(i.target) }),
});

export const AUDIO_MODELS: ModelDef[] = [tts, seedAudio, suno, thinkSound];
export const TOOL_MODELS: ModelDef[] = [upscale, captionRemoval, talkingPhoto, talkingVideo, motionTransfer, productAvatar, actorSwap, headSwap];
