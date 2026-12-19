import type { ModelDef, Params } from "../types";
import type { TextLimit } from "../limits";
import { RATIOS, area, dur, num, o, pAud, pImg, pPrompt, pTxt, pVid, secs, sel, sld, split, tog, txt } from "./helpers";

const first = (a?: string[]) => (a && a.length ? a[0] : undefined);

/* ───────────────────────── Seedance 2.x ───────────────────────── */

/**
 * Every Seedance endpoint accepts 5,000 prompt characters; past that the request is refused.
 *
 * Declared once here and copied onto each Seedance model rather than repeated inline, so a member
 * added to the group later cannot arrive without it — a test walks the whole group and fails if one
 * does. `registry/index.ts` turns it into the check that runs against the request body.
 */
const SEEDANCE_LIMITS: TextLimit[] = [{ key: "prompt", max: 5000, source: "Seedance" }];
function seedance2(cfg: {
  id: string; name: string; versions: [string, string][]; def: string; desc: string; badge?: string;
}): ModelDef {
  const v = (p: Params) => p.model_version as string;
  const n25 = (p: Params) => v(p) === "2.5" || v(p) === "2.5-flash";
  const maxImg = (p: Params) => (v(p) === "2.5" ? 30 : v(p) === "2.5-flash" ? 10 : 9);
  const maxMed = (p: Params) => (v(p) === "2.5" ? 10 : v(p) === "2.5-flash" ? 5 : 3);
  const isRef = (p: Params) => p.mode === "reference";
  const edit = (p: Params) => isRef(p) && n25(p) && p.omni_reference_task_type === "edit";
  return {
    id: cfg.id, name: cfg.name, group: "Seedance", kind: "video", out: ["video"], desc: cfg.desc, badge: cfg.badge,
    endpoint: "/v1/seedance2Video/start", detail: (id) => `/v1/seedance2Video/${id}`,
    textLimits: SEEDANCE_LIMITS,
    fields: [
      sel("mode", "Mode", o(["text-to-video", "Text → Video"], ["image-to-video", "Image → Video"], ["first-last-frames", "First + Last frame"], ["reference", "Reference (multi-modal)"]), "text-to-video", { full: true }),
      sel("model_version", "Tier", o(...cfg.versions), cfg.def, { show: () => cfg.versions.length > 1 }),
      sel("omni_reference_task_type", "Reference task", o(["reference", "Reference"], ["edit", "Edit video"], ["extend", "Extend video"]), "reference", { show: (p) => isRef(p) && n25(p) }),
      dur(cfg.id, (p) => (n25(p) ? 30 : 15), 5, { show: (p) => !edit(p) }),
      sel("aspect_ratio", "Aspect ratio", o("adaptive", ...RATIOS), "16:9"),
      sel("resolution", "Resolution", (p) => (v(p) === "standard" || v(p) === "2.5" ? o("480p", "720p", "1080p", "4k") : o("480p", "720p")), "720p"),
      tog("generate_audio", "Generate audio", true),
    ],
    ports: [
      pPrompt({ min: 1, hint: "Reference assets in the prompt as [Image 1], [Video 1], [Audio 1]… · up to 5,000 characters" }),
      pImg("image", "First frame", 1, { show: (p) => p.mode === "image-to-video", min: 1 }),
      pImg("firstFrame", "First frame", 1, { show: (p) => p.mode === "first-last-frames", min: 1 }),
      pImg("lastFrame", "Last frame", 1, { show: (p) => p.mode === "first-last-frames" || p.mode === "image-to-video", min: (p) => (p.mode === "first-last-frames" ? 1 : 0) }),
      pImg("refImages", "Reference images", maxImg, { show: isRef }),
      pVid("refVideos", "Reference videos", (p) => (edit(p) ? 1 : maxMed(p)), { show: isRef, min: (p) => (edit(p) ? 1 : 0) }),
      pAud("refAudios", "Reference audio", maxMed, { show: isRef }),
    ],
    validate: (p, i) => {
      if (isRef(p) && !i.refImages.length && !i.refVideos.length && !i.refAudios.length) return "Reference mode needs at least one reference asset.";
      if (isRef(p) && !n25(p) && i.refAudios.length && !i.refImages.length && !i.refVideos.length) return "Seedance 2.0 audio must accompany an image or video reference.";
    },
    build: (p, i, c) => {
      const b: Record<string, any> = {
        mode: p.mode, model_version: p.model_version, prompt: c.prompt, aspect_ratio: p.aspect_ratio,
        resolution: p.resolution, generate_audio: p.generate_audio, duration: edit(p) ? -1 : p.duration,
      };
      if (p.mode === "image-to-video") { b.image_url = first(i.image); b.last_frame_url = first(i.lastFrame); }
      if (p.mode === "first-last-frames") { b.first_frame_url = first(i.firstFrame); b.last_frame_url = first(i.lastFrame); }
      if (isRef(p)) {
        b.reference_urls = i.refImages; b.video_urls = i.refVideos; b.audio_urls = i.refAudios;
        if (n25(p)) { b.omni_reference_task_type = p.omni_reference_task_type; if (p.omni_reference_task_type !== "reference") b.aspect_ratio = "adaptive"; }
      }
      return b;
    },
  };
}

/* ───────────────────────── PixVerse ───────────────────────── */

/**
 * PixVerse V7 (`POST /v1/pixverseV7Video/start`): text, single start image, or multi-modal
 * reference generation. Prompt is required except in image-to-video mode; reference mode cites
 * assets inline as `@Image1` / `@Video1` / `@Audio1` (counted inside the 20,000-character cap).
 * Quality is the billed tier (480p…2K per second); duration is a free integer 3–60 (default 10).
 * Reference videos add their measured length to the billed seconds — quoted as output-only, and
 * marked unpriced when reference videos are wired (see usdPricing.exactCatalogKey).
 */
const pixverseV7: ModelDef = {
  id: "pixverse-v7", name: "PixVerse V7", group: "PixVerse", kind: "video", out: ["video"],
  badge: "3–60s · 2K", desc: "PixVerse V7 text / image / reference video with native audio — 480p to 2K.",
  endpoint: "/v1/pixverseV7Video/start", detail: (id) => `/v1/pixverseV7Video/${id}`,
  textLimits: [{ key: "prompt", max: 20000, source: "PixVerse" }],
  fields: [
    sel("mode", "Mode", o(["text-to-video", "Text → Video"], ["image-to-video", "Image → Video"], ["reference-to-video", "Reference (multi-modal)"]), "text-to-video", { full: true }),
    sel("quality", "Quality (billed/s)", o(["480p", "480p"], ["720p", "720p"], ["1080p", "1080p"], ["2k", "2K"]), "1080p"),
    sld("duration", "Duration", 3, 60, 10, { unit: "s" }),
    // `auto` exists only in reference mode; image mode simply follows the input picture.
    sel("aspect_ratio", "Aspect ratio", (p) => (p.mode === "reference-to-video"
      ? o("16:9", "4:3", "3:2", "21:9", "1:1", "9:16", "3:4", "2:3", "auto")
      : o("16:9", "4:3", "3:2", "21:9", "1:1", "9:16", "3:4", "2:3")), "16:9"),
    tog("generate_audio_switch", "Generate audio", true),
  ],
  ports: [
    pPrompt({
      min: (p) => (p.mode === "image-to-video" ? 0 : 1),
      hint: "Reference mode: cite assets as @Image1 / @Video1 / @Audio1",
    }),
    pImg("image", "Start image", 1, { show: (p) => p.mode === "image-to-video", min: 1 }),
    pImg("refImages", "Reference images", 30, { show: (p) => p.mode === "reference-to-video" }),
    pVid("refVideos", "Reference videos", 5, { show: (p) => p.mode === "reference-to-video", hint: "3–30s each, ≤30s total" }),
    pAud("refAudios", "Reference audio", 5, { show: (p) => p.mode === "reference-to-video", hint: "3–30s each, ≤30s total" }),
  ],
  validate: (p, i) => {
    if (p.mode === "reference-to-video" && !i.refImages.length && !i.refVideos.length && !i.refAudios.length) {
      return "Reference mode needs at least one image, video or audio reference.";
    }
  },
  build: (p, i, c) => {
    const b: Record<string, any> = {
      mode: p.mode, duration: Number(p.duration), quality: p.quality,
      aspect_ratio: p.aspect_ratio, generate_audio_switch: !!p.generate_audio_switch,
    };
    if (p.mode === "image-to-video") b.image_urls = [first(i.image)];
    if (p.mode === "reference-to-video") {
      if (i.refImages.length) b.reference_image_urls = i.refImages;
      if (i.refVideos.length) b.reference_video_urls = i.refVideos;
      if (i.refAudios.length) b.reference_audio_urls = i.refAudios;
    }
    if (c.prompt) b.prompt = c.prompt;
    return b;
  },
};

/* ───────────────────────── Kling ───────────────────────── */

/**
 * Kling prompt limits: 1,000 on 2.6 and 3.0, 2,500 on Omni, 26,000 on 4.0.
 *
 * 4.0's number is the larger of the two the provider documents — 26,000 applies to English, 11,000 to
 * non-English, and a mixed prompt is bounded by a weighted sum. Only the loosest case is encoded, so a
 * non-English prompt between the two is not warned about; under-reporting leaves the request to the
 * provider's own rejection rather than refusing a prompt it would have accepted.
 *
 * Omni's storyboard carries one prompt per shot as well as the top-level prompt, and a shot written as
 * its own 26,000-character scene would be refused even though the shared prompt fits.
 */
const KLING_LIMITS: TextLimit[] = [{ key: "prompt", max: 1000, source: "Kling" }];
const KLING_OMNI_LIMITS: TextLimit[] = [
  { key: "prompt", max: 2500, source: "Kling Omni" },
  { key: "multi_prompt[].prompt", max: 2500, source: "Kling Omni" },
];
const KLING4_LIMITS: TextLimit[] = [{ key: "prompt", max: 26000, source: "Kling 4.0" }];
const kling4: ModelDef = {
  id: "kling-4.0", name: "Kling 4.0", group: "Kling", kind: "video", out: ["video"], badge: "Multi-ref",
  desc: "Text, keyframes (up to 10) and multimodal reference video, 3–30s.",
  endpoint: "/v1/klingVideo/start", detail: (id) => `/v1/klingVideo/${id}`,
  textLimits: KLING4_LIMITS,
  fields: [
    sel("mode", "Mode", o(["text-to-video", "Text → Video"], ["image-to-video", "Keyframes → Video"], ["reference-to-video", "Reference → Video"]), "text-to-video", { full: true }),
    sel("version", "Version", o(["4.0", "Kling 4.0"], ["4.0-flash", "Kling 4.0 Flash"]), "4.0"),
    sel("resolution", "Resolution", (p) => (p.version === "4.0-flash" ? o(["720p", "720p (Flash is 720p only)"]) : o("720p", "1080p")), "720p"),
    // Reference mode only renders 3 / 5 / 10 / 15 s in A2E's app, so it gets a select;
    // the other two modes keep the free 3–30 s slider.
    // Text and keyframes keep the free slider; reference mode renders only 3/5/10/15 s in
    // A2E's own app, so it gets fixed stops under its own label (a slider that snaps would
    // just feel broken).
    dur("kling-4.0", (p) => (p.version === "4.0-flash" ? 20 : 30), 10),
    sel("aspect_ratio", "Aspect ratio", (p) => (p.mode === "reference-to-video" ? o("adaptive", "16:9", "9:16", "1:1", "21:9") : o("16:9", "9:16", "1:1", "21:9")), "16:9", { show: (p) => p.mode !== "image-to-video" }),
    // A2E's reference mode can swing into an existing clip; providers call this "edit last video".
    tog("edit_last_video", "Edit last video (reference mode)", false, { show: (p) => p.mode === "reference-to-video", hint: "Treat the base video as footage to modify rather than a style reference" }),
    area("element_ids", "Elements (≤7)", { show: (p) => p.mode === "reference-to-video", hint: "Kling Element ids — comma or line separated", adv: true }),
    area("voice_ids", "Voices (≤3)", { show: (p) => p.mode === "reference-to-video", hint: "Custom voice ids — comma or line separated", adv: true }),
  ],
  ports: [
    pPrompt({ min: 1, hint: "Reference with @image_1, @video_1, @voice_1, @ElementName" }),
    pImg("firstFrame", "First frame", 1, { show: (p) => p.mode !== "text-to-video", min: (p) => (p.mode === "image-to-video" ? 1 : 0) }),
    pImg("midFrames", "Middle frames", 8, { show: (p) => p.mode === "image-to-video" }),
    pImg("lastFrame", "Last frame", 1, { show: (p) => p.mode !== "text-to-video" }),
    pImg("refImages", "Reference images", 10, { show: (p) => p.mode === "reference-to-video" }),
    // A2E caps reference clips at 3 clips / 30 s total inside its own UI; keep the port
    // generous and let the server enforce, but say the limit in the label.
    pVid("refVideos", "Reference videos (≤3, 30s total)", 5, { show: (p) => p.mode === "reference-to-video" }),
    // Elements are named Kling assets: images, voices or characters referenced as @name.
    pTxt("elements", "Elements (≤7)", 1, { show: (p) => p.mode === "reference-to-video", textKey: "element_ids", hint: "Kling Element ids — comma or line separated" }),
    pTxt("voices", "Voices (≤3)", 1, { show: (p) => p.mode === "reference-to-video", textKey: "voice_ids", hint: "Custom voice ids — comma or line separated" }),
  ],
  validate: (p, i) => {
    const frames = i.firstFrame.length + i.midFrames.length + i.lastFrame.length;
    if (p.mode === "image-to-video" && (frames < 1 || frames > 10)) return "Keyframes mode needs 1–10 keyframes.";
    if (p.mode === "reference-to-video") {
      const total = frames + i.refImages.length + i.refVideos.length + split([...i.elements, p.element_ids].join(",")).length + split([...i.voices, p.voice_ids].join(",")).length;
      if (total === 0) return "Reference mode needs at least one asset.";
      if (total > 15) return `Too many assets (${total}/15).`;
      if (frames + i.refImages.length > 10) return "Images + keyframes must be ≤ 10.";
    }
  },
  build: (p, i, c) => {
    const reference = p.mode === "reference-to-video";
    const b: Record<string, any> = {
      mode: p.mode, version: p.version, prompt: c.prompt, resolution: p.resolution,
      duration: String(p.duration),
    };
    if (p.mode !== "image-to-video") b.aspect_ratio = p.aspect_ratio;
    if (p.mode !== "text-to-video") {
      const kf: { type: string; url: string }[] = [];
      i.firstFrame.slice(0, 1).forEach((url) => kf.push({ type: "first_frame", url }));
      i.midFrames.forEach((url) => kf.push({ type: "middle_frame", url }));
      i.lastFrame.slice(0, 1).forEach((url) => kf.push({ type: "last_frame", url }));
      if (kf.length) b.keyframes = kf;
    }
    if (reference) {
      b.reference_image_urls = i.refImages;
      b.reference_video_urls = i.refVideos;
      b.element_ids = split([...i.elements, p.element_ids].join(",")).slice(0, 7);
      b.voice_ids = split([...i.voices, p.voice_ids].join(",")).slice(0, 3);
      if (p.edit_last_video) b.edit_last_video = true;
    }
    return b;
  },
};

/**
 * Kling 4.5 Preview rides the same `/v1/klingVideo/start` endpoint as 4.0, but the provider
 * rejects the legacy controls (`quality_mode`, `model_version`, `seed`, `cfg_scale`, `output_mode`,
 * `character_orientation`) and audio is always on — so it is its own definition rather than another
 * version option on the 4.0 node. 3–45 s (default 30), 480p draft / 1080p final (default 1080p),
 * prompt up to 52,000 English characters. `draft-to-video` (1080p conversion of your own 480p
 * draft) waits for its input field to be documented before it ships.
 */
const kling45: ModelDef = {
  id: "kling-4.5", name: "Kling 4.5 Preview", group: "Kling", kind: "video", out: ["video"], badge: "45s · Audio",
  desc: "Kling 4.5 Preview: text or image to video with native audio, 480p draft or 1080p final, 3–45 seconds.",
  endpoint: "/v1/klingVideo/start", detail: (id) => `/v1/klingVideo/${id}`,
  textLimits: [{ key: "prompt", max: 52000, source: "Kling 4.5" }],
  fields: [
    sel("mode", "Mode", o(["text-to-video", "Text → Video"], ["image-to-video", "Image → Video"]), "text-to-video", { full: true }),
    sel("resolution", "Resolution", o("480p", "1080p"), "1080p", { hint: "480p is the draft tier — billed at the 480p rate" }),
    sld("duration", "Duration", 3, 45, 30, { unit: "s" }),
    // aspect_ratio only applies to text-to-video: image-to-video inherits the frame's ratio.
    sel("aspect_ratio", "Aspect ratio", o("adaptive", "16:9", "9:16", "1:1", "4:3", "3:4"), "adaptive", { show: (p) => p.mode === "text-to-video" }),
  ],
  ports: [
    pPrompt({ min: 1, hint: "≤52,000 English characters (mixed text scales proportionally)" }),
    pImg("image", "First frame", 1, { show: (p) => p.mode === "image-to-video", min: 1 }),
    pImg("endImage", "End frame (optional)", 1, { show: (p) => p.mode === "image-to-video", min: 0 }),
  ],
  // No validate(): the duration slider is clamped to 3–45 by normalizeParams and the first-frame
  // requirement is enforced by the port's min before a body is ever assembled.
  build: (p, i, c) => {
    const b: Record<string, unknown> = {
      mode: p.mode,
      version: "4.5-preview",
      prompt: c.prompt,
      duration: Number(p.duration),
      resolution: p.resolution,
    };
    if (p.mode === "text-to-video") b.aspect_ratio = p.aspect_ratio;
    if (i.image.length) b.image_url = first(i.image);
    if (i.endImage.length) b.end_image_url = first(i.endImage);
    return b;
  },
};

function klingLegacy(version: "2.6" | "3.0"): ModelDef {
  const v3 = version === "3.0";
  const fast = (p: Params) => v3 && p.mode !== "motion-control" && p.model_version === "fast";
  const durField = dur(`kling-${version}`, v3 ? 15 : 10, 5, { show: (p) => p.mode !== "motion-control" });
  return {
    id: `kling-${version}`, name: `Kling ${version}`, group: "Kling", kind: "video", out: ["video"],
    badge: v3 ? "4K · Fast" : undefined,
    desc: v3 ? "Text / image / motion-control, 3–15s, std · pro · native 4K, fast tier." : "Text / image / motion-control, 5s or 10s, native sound in PRO.",
    endpoint: "/v1/klingVideo/start", detail: (id) => `/v1/klingVideo/${id}`,
    textLimits: KLING_LIMITS,
    fields: [
      sel("mode", "Mode", o(["text-to-video", "Text → Video"], ["image-to-video", "Image → Video"], ["motion-control", "Motion control"]), "text-to-video", { full: true }),
      // Cheap.dev supports Fast tier and Native 4K on Kling 3.0 text-to-video / image-to-video only.
      ...(v3 ? [sel("model_version", "Tier", o(["standard", "Standard"], ["fast", "Fast"]), "standard", { show: (p) => p.mode !== "motion-control" })] : []),
      // The compatible model API exposes std / pro / 4K on 3.0 text/image; motion-control and 2.6 support std / pro only.
      sel(
        "quality_mode",
        "Quality",
        v3
          ? (p) => (p.mode === "motion-control" ? o(["std", "Standard 720p"], ["pro", "Pro 1080p"]) : o(["std", "Standard 720p"], ["pro", "Pro 1080p"], ["4k", "Native 4K"]))
          : o(["std", "Standard"], ["pro", "Pro"]),
        "std",
        { show: (p) => !fast(p) },
      ),
      sel("resolution", "Resolution", o("720p", "1080p"), "720p", { show: fast }),
      durField,
      sel("aspect_ratio", "Aspect ratio", o("16:9", "9:16", "1:1"), "16:9", { show: (p) => p.mode === "text-to-video" }),
      sel("character_orientation", "Orientation from", o(["video", "Video (3–30s)"], ["image", "Image (3–10s)"]), "video", { show: (p) => p.mode === "motion-control" }),
      tog("sound", "Generate sound", false, {
        show: v3 ? undefined : (p) => p.quality_mode === "pro",
        hint: v3 ? undefined : "PRO quality only",
      }),
      txt("element_ids", "Element IDs", { adv: true, full: true, hint: "Kling Element asset_id values, comma separated" }),
    ],
    ports: [
      pPrompt({ min: 1 }),
      pImg("image", "Image", 1, { show: (p) => p.mode !== "text-to-video", min: 1 }),
      pImg("endImage", "End frame (PRO)", 1, { show: (p) => p.mode === "image-to-video" }),
      pVid("video", "Motion video", 1, { show: (p) => p.mode === "motion-control", min: 1 }),
    ],
    build: (p, i, c) => {
      const b: Record<string, any> = { mode: p.mode, prompt: c.prompt, version };
      if (v3) b.model_version = p.mode === "motion-control" ? "standard" : p.model_version;
      if (fast(p)) b.resolution = p.resolution; else b.quality_mode = p.quality_mode;
      if (p.mode !== "motion-control") b.duration = String(p.duration);
      if (p.mode === "text-to-video") b.aspect_ratio = p.aspect_ratio;
      if (p.mode !== "text-to-video") b.image_url = first(i.image);
      if (p.mode === "image-to-video") b.end_image_url = first(i.endImage);
      if (p.mode === "motion-control") { b.video_url = first(i.video); b.character_orientation = p.character_orientation; }
      b.sound = !!p.sound && !(!v3 && p.quality_mode === "std");
      b.element_ids = split(p.element_ids);
      return b;
    },
  };
}

const klingOmni: ModelDef = {
  id: "kling-omni", name: "Kling 3.0 Omni", group: "Kling", kind: "video", out: ["video"], badge: "Multi-shot",
  desc: "All-in-one: up to 7 reference images, Elements, multi-shot storyboard, native sound.",
  endpoint: "/v1/klingOmni/start", detail: (id) => `/v1/klingOmni/${id}`,
  textLimits: KLING_OMNI_LIMITS,
  fields: [
    sel("mode", "Quality", o(["std", "Standard 720p"], ["pro", "Pro 1080p"], ["4k", "Native 4K"]), "std"),
    dur("kling-3.0", 15, 5),
    sel("aspect_ratio", "Aspect ratio", o("16:9", "9:16", "1:1"), "16:9"),
    tog("sound", "Native sound", false),
    tog("multi_shot", "Multi-shot", false),
    sel("shot_type", "Shot type", o(["intelligence", "AI Director"], ["customize", "Manual storyboard"]), "intelligence", { show: (p) => p.multi_shot }),
    { key: "multi_prompt", label: "Storyboard (1–6 shots)", type: "shots", def: [{ prompt: "", duration: "3" }], full: true, show: (p) => p.multi_shot && p.shot_type === "customize", max: 6 },
    txt("element_ids", "Element IDs (≤3 with images)", { adv: true, full: true }),
  ],
  ports: [
    pPrompt({ hint: "Reference images in the prompt as <<<image_1>>>, <<<image_2>>>…" }),
    pImg("images", "Reference images", 7),
  ],
  validate: (p, i) => {
    if (p.multi_shot && p.shot_type === "customize") {
      const total = (p.multi_prompt || []).reduce((a: number, s: any) => a + Number(s.duration || 0), 0);
      if (total !== Number(p.duration)) return `Storyboard durations (${total}s) must equal the total duration (${p.duration}s).`;
    }
    if (i.images.length && split(p.element_ids).length > 3) return "At most 3 Elements with reference images.";
  },
  build: (p, i, c) => {
    const b: Record<string, any> = { prompt: c.prompt, image_list: i.images, element_ids: split(p.element_ids), mode: p.mode, duration: String(p.duration), aspect_ratio: p.aspect_ratio, sound: !!p.sound, multi_shot: !!p.multi_shot };
    if (p.multi_shot) {
      b.shot_type = p.shot_type;
      if (p.shot_type === "customize") b.multi_prompt = (p.multi_prompt || []).map((s: any) => ({ prompt: s.prompt, duration: String(s.duration) }));
    }
    return b;
  },
};

/* ───────────────────────── Wan ───────────────────────── */

/**
 * Wan prompt limits: 1,000 characters on the 2.x image-to-video endpoints, 20,000 on Wan 3.0.
 *
 * 3.0's two tiers — `wan3.0-video` and `wan3.0-video-prime` — share the larger limit, so this stays a
 * single entry rather than a function of the selected model. The WAN 3.0 body nests its prompt under
 * `input`, which is why the key is a path.
 *
 * Declared once and referenced by every Wan model, so one added to the group later cannot arrive
 * without a limit; a test walks the group and fails if any member is missing one.
 */
export const WAN_LIMITS: TextLimit[] = [{ key: "prompt", max: 1000, source: "Wan" }];
const WAN30_LIMITS: TextLimit[] = [{ key: "input.prompt", max: 20000, source: "Wan 3.0" }];
const wan30: ModelDef = {
  id: "wan-3.0", name: "Wan 3.0", group: "Wan", kind: "video", out: ["video"], badge: "30s · Multi-ref",
  desc: "All-in-one: text, first/last frames and image·video·audio references. Up to 30s.",
  endpoint: "/v1/userWan30/start", detail: (id) => `/v1/userWan30/${id}`,
  textLimits: WAN30_LIMITS,
  fields: [
    sel("mode", "Mode", o(["text-to-video", "Text → Video"], ["first-frame", "First frame"], ["first-last-frames", "First + Last frame"], ["reference", "Reference"]), "text-to-video", { full: true }),
    sel("model", "Model", o(["wan3.0-video", "Standard (≈14 min)"], ["wan3.0-video-prime", "Prime (≈2 min)"]), "wan3.0-video", { full: true }),
    sel("resolution", "Resolution", o("480P", "720P", "1080P"), "1080P"),
    sel("ratio", "Aspect ratio", o("adaptive", "16:9", "4:3", "1:1", "3:4", "9:16"), "adaptive"),
    dur("wan-3.0", 30, 5),
    tog("audio", "Generate audio", true),
    tog("prompt_extend", "Prompt rewrite", false, { adv: true }),
  ],
  ports: [
    pPrompt({ min: 1 }),
    pImg("firstFrame", "First frame", 1, { show: (p) => p.mode === "first-frame" || p.mode === "first-last-frames", min: 1 }),
    pImg("lastFrame", "Last frame", 1, { show: (p) => p.mode === "first-last-frames", min: 1 }),
    pImg("refImages", "Reference images", 9, { show: (p) => p.mode === "reference" }),
    pVid("refVideos", "Reference videos", 3, { show: (p) => p.mode === "reference", hint: "Each 1–15s, total ≤15s" }),
    pAud("refAudios", "Reference audio", 3, { show: (p) => p.mode === "reference" }),
  ],
  validate: (p, i) => {
    if (p.resolution !== "480P" && p.resolution !== "720P" && p.resolution !== "1080P") {
      return `Wan 3.0 supports 480P, 720P, or 1080P (${p.resolution} is not supported).`;
    }
    const d = Number(p.duration);
    if (!Number.isInteger(d) || d < 2 || d > 30) {
      return `Wan 3.0 supports 2–30s (${p.duration}s is not supported).`;
    }
    if (p.mode === "reference" && !i.refImages.length && !i.refVideos.length && !i.refAudios.length) return "Reference mode needs at least one asset.";
  },
  build: async (p, i, c) => {
    const media: any[] = [];
    if (p.mode === "first-frame" || p.mode === "first-last-frames") media.push({ type: "first_frame", url: first(i.firstFrame) });
    if (p.mode === "first-last-frames") media.push({ type: "last_frame", url: first(i.lastFrame) });
    if (p.mode === "reference") {
      i.refImages.forEach((url) => media.push({ type: "reference_image", url }));
      for (const url of i.refVideos) media.push({ type: "reference_video", url, duration: Math.round((await c.duration(url)) * 10) / 10 || undefined });
      for (const url of i.refAudios) media.push({ type: "reference_audio", url, duration: Math.round((await c.duration(url)) * 10) / 10 || undefined });
    }
    return {
      model: p.model, mode: p.mode, input: { prompt: c.prompt, media },
      parameters: { resolution: p.resolution, ratio: p.ratio, duration: p.duration, audio: !!p.audio, prompt_extend: !!p.prompt_extend },
    };
  },
};

const wan27: ModelDef = {
  id: "wan-2.7", name: "Wan 2.7", group: "Wan", kind: "video", out: ["video"], badge: "6 modes",
  desc: "Text, first frame, first+last, reference, video extend and video edit.",
  endpoint: "/v1/userWan25/start", detail: (id) => `/v1/userWan25/${id}`,
  textLimits: WAN_LIMITS,
  fields: [
    sel("task_type", "Mode", o(["text_to_video", "Text → Video"], ["first_frame", "First frame"], ["first_last_frame", "First + Last frame"], ["reference_image", "Reference (images/videos)"], ["video_extend", "Extend video"], ["video_edit", "Edit video"]), "text_to_video", { full: true }),
    sel("resolution", "Resolution", o("720p", "1080p"), "720p"),
    dur("wan-2.7", (p) => (p.task_type === "video_edit" ? 10 : 15), 5),
    sel("ratio", "Aspect ratio", o("16:9", "9:16", "1:1", "4:3", "3:4"), "16:9", { show: (p) => p.task_type === "text_to_video" || p.task_type === "reference_image" }),
    tog("audio", "Generate audio", true),
    tog("enable_prompt_expansion", "Prompt expansion", false, { adv: true }),
    tog("multi_shots", "Multi-shot", false, { adv: true, show: (p) => p.enable_prompt_expansion }),
  ],
  ports: [
    pPrompt({ min: 1 }),
    pImg("image", "First frame", 1, { show: (p) => p.task_type === "first_frame" || p.task_type === "first_last_frame", min: 1 }),
    pImg("lastFrame", "Last frame", 1, { show: (p) => p.task_type === "first_last_frame" || p.task_type === "video_extend", min: (p) => (p.task_type === "first_last_frame" ? 1 : 0) }),
    pImg("refImages", "Reference images", (p) => (p.task_type === "video_edit" ? 3 : 5), { show: (p) => p.task_type === "reference_image" || p.task_type === "video_edit", hint: "Images + videos ≤ 5 in reference mode" }),
    pVid("refVideos", "Reference videos", 5, { show: (p) => p.task_type === "reference_image" }),
    pVid("clip", "Clip to extend", 1, { show: (p) => p.task_type === "video_extend", min: 1 }),
    pVid("editVideo", "Video to edit", 1, { show: (p) => p.task_type === "video_edit", min: 1 }),
    pAud("audioIn", "Driving audio", 1, { show: (p) => p.task_type === "first_frame" || p.task_type === "first_last_frame", hint: "WAV/MP3, 3–30s" }),
  ],
  validate: (p, i) => {
    if (p.resolution !== "720p" && p.resolution !== "1080p") {
      return `Wan 2.7 supports 720p or 1080p (${p.resolution} is not supported).`;
    }
    const d = Number(p.duration);
    if (p.task_type === "video_edit" && (d < 5 || d > 10)) {
      return `Wan 2.7 Edit video accepts 5–10s (${p.duration}s is not supported).`;
    }
    if (p.task_type === "reference_image") {
      const n = i.refImages.length + i.refVideos.length;
      if (n < 1) return "Reference mode needs at least one image or video.";
      if (n > 5) return `Reference media ${n}/5.`;
      if (i.refVideos.length > 0 && d > 10) {
        return `Wan 2.7 Reference with video inputs accepts 2–10s (${p.duration}s is not supported).`;
      }
    }
  },
  build: (p, i, c) => {
    const b: Record<string, any> = {
      model: "wan2.7-i2v", task_type: p.task_type, prompt: c.prompt, duration: String(p.duration), resolution: p.resolution,
      audio: !!p.audio, enable_prompt_expansion: !!p.enable_prompt_expansion, multi_shots: !!(p.enable_prompt_expansion && p.multi_shots),
    };
    if (p.task_type === "text_to_video" || p.task_type === "reference_image") b.ratio = p.ratio;
    if (p.task_type === "first_frame" || p.task_type === "first_last_frame") { b.image_url = first(i.image); b.audio_url = first(i.audioIn); }
    if (p.task_type === "first_last_frame" || p.task_type === "video_extend") b.last_frame_url = first(i.lastFrame);
    if (p.task_type === "reference_image") b.reference_media = [...i.refImages.map((url) => ({ type: "reference_image", url })), ...i.refVideos.map((url) => ({ type: "reference_video", url }))];
    if (p.task_type === "video_extend") b.first_clip_url = first(i.clip);
    if (p.task_type === "video_edit") { b.edit_video_url = first(i.editVideo); b.reference_image_urls = i.refImages; }
    return b;
  },
};

function wanI2V(cfg: {
  id: string;
  name: string;
  desc: string;
  models: [string, string][];
  def: string;
  durations?: [string, string][];
  resolutions?: string[];
}): ModelDef {
  const resolutions = cfg.resolutions ?? ["480p", "720p", "1080p"];
  const defRes = resolutions.includes("720p") ? "720p" : resolutions[0];
  return {
    id: cfg.id, name: cfg.name, group: "Wan", kind: "video", out: ["video"], desc: cfg.desc,
    endpoint: "/v1/userWan25/start", detail: (id) => `/v1/userWan25/${id}`,
    textLimits: WAN_LIMITS,
    fields: [
      sel("model", "Model", o(...cfg.models), cfg.def, { show: () => cfg.models.length > 1, full: true }),
      sel("resolution", "Resolution", o(...resolutions), defRes),
      cfg.durations ? sel("duration", "Duration", o(...cfg.durations), "5") : dur(cfg.id, 15, 5),
      tog("audio", "Generate audio", true),
      tog("enable_prompt_expansion", "Prompt expansion", false, { adv: true }),
      tog("multi_shots", "Multi-shot", false, { adv: true, show: (p) => p.enable_prompt_expansion }),
    ],
    ports: [pPrompt({ min: 1 }), pImg("image", "Image", 1, { min: 1 }), pAud("audioIn", "Driving audio", 1, { hint: "WAV/MP3, 3–30s" })],
    validate: (p) => {
      if (!resolutions.includes(String(p.resolution))) {
        return `${cfg.name} supports ${resolutions.join(" or ")} (${p.resolution} is not supported).`;
      }
    },
    build: (p, i, c) => ({
      model: p.model || cfg.def, prompt: c.prompt, image_url: first(i.image), audio_url: first(i.audioIn), duration: String(p.duration), resolution: p.resolution,
      audio: !!p.audio, enable_prompt_expansion: !!p.enable_prompt_expansion, multi_shots: !!(p.enable_prompt_expansion && p.multi_shots),
    }),
  };
}

const wan26R2V: ModelDef = {
  id: "wan-2.6-r2v", name: "Wan 2.6 Reference", group: "Wan", kind: "video", out: ["video"], badge: "Multi-ref",
  desc: "Reference-to-video from up to 5 images/videos. Use character1, character2… in prompt.",
  endpoint: "/v1/userWan26R2V/start", detail: (id) => `/v1/userWan26R2V/${id}`,
  textLimits: WAN_LIMITS,
  fields: [
    sel("model", "Model", o(["wan2.6-r2v-flash", "Flash"], ["wan2.6-r2v", "Standard"]), "wan2.6-r2v-flash"),
    dur("wan-2.6", 10, 5),
    sel("resolution", "Resolution", o("720p", "1080p"), "720p"),
    sel("aspect_ratio", "Aspect ratio", o("16:9", "9:16", "1:1", "4:3", "3:4"), "16:9"),
    sel("shot_type", "Shots", o(["single", "Single"], ["multi", "Multi"]), "single"),
    tog("audio", "Generate audio", true, { show: (p) => p.model !== "wan2.6-r2v" }),
  ],
  ports: [pPrompt({ min: 1, hint: "Refer to inputs as character1, character2…" }), { id: "refs", type: ["image", "video"], label: "Reference image / video", max: 5, min: 1 }],
  build: async (p, i, c) => {
    const cap = i.refs.length ? Math.floor((5 / i.refs.length) * 100) / 100 : 0;
    const durs: number[] = [];
    for (const url of i.refs) durs.push(c.typeOf(url) === "video" ? Math.min(cap, Math.max(1, Math.round(await c.duration(url)) || 5)) : 0);
    return {
      model: p.model, reference_urls: i.refs, reference_durations: durs, prompt: c.prompt, duration: String(p.duration),
      resolution: p.resolution, aspect_ratio: p.aspect_ratio, shot_type: p.shot_type,
      audio: p.model === "wan2.6-r2v" ? true : !!p.audio,
    };
  },
};

const wanSpicy: ModelDef = {
  id: "wan-spicy", name: "Wan Spicy", group: "Wan", kind: "video", out: ["video"],
  desc: "Image-to-video, Wan 2.7 (audio) or Wan 2.2 spicy variants.",
  endpoint: "/v1/userWanSpicy/start", detail: (id) => `/v1/userWanSpicy/${id}`,
  textLimits: WAN_LIMITS,
  fields: [
    sel("model", "Model", o(["wan2.7-i2v-spicy", "Wan 2.7 Spicy"], ["wan2.2-i2v-spicy", "Wan 2.2 Spicy"]), "wan2.7-i2v-spicy", { full: true }),
    sel("resolution", "Resolution", (p) => (p.model === "wan2.2-i2v-spicy" ? o("480p", "720p") : o("720p", "1080p")), "720p"),
    sel("duration_s", "Duration", (p) => (p.model === "wan2.2-i2v-spicy" ? o(["5", "5s"], ["8", "8s"]) : secs(2, 15)), "5"),
    tog("prompt_extend", "Prompt extend", true),
  ],
  ports: [pPrompt({ min: 1 }), pImg("image", "Image", 1, { min: 1 }), pAud("audioIn", "Audio", 1, { show: (p) => p.model !== "wan2.2-i2v-spicy" })],
  build: (p, i, c) => ({
    model: p.model, prompt: c.prompt, image_url: first(i.image), audio_url: first(i.audioIn), resolution: p.resolution, duration: Number(p.duration_s),
    prompt_extend: !!p.prompt_extend,
  }),
};

/* ───────────────────────── HappyHorse ───────────────────────── */
const happyhorse: ModelDef = {
  id: "happyhorse", name: "HappyHorse", group: "HappyHorse", kind: "video", out: ["video"], badge: "1.0 · 1.1",
  desc: "Alibaba DashScope: T2V, I2V, R2V (up to 9 refs) and video edit.",
  endpoint: "/v1/userHappyhorseVideo/start", detail: (id) => `/v1/userHappyhorseVideo/${id}`,
  textLimits: [{ key: "prompt", max: 2500, source: "HappyHorse" }],
  fields: [
    sel("mode", "Mode", o(["t2v", "Text → Video"], ["i2v", "Image → Video"], ["r2v", "Reference → Video"], ["video-edit", "Video edit"]), "t2v", { full: true }),
    sel("model_version", "Version", o("1.0", "1.1"), "1.1", { show: (p) => p.mode !== "video-edit" }),
    sel("resolution", "Resolution", (p) => (p.model_version === "1.1" && p.mode !== "video-edit" ? o("480P", "720P", "1080P") : o("720P", "1080P")), "720P"),
    dur("happyhorse", 15, 5, { show: (p) => p.mode !== "video-edit" }),
    sel("ratio", "Aspect ratio", (p) => (p.model_version === "1.1" ? o("16:9", "9:16", "1:1", "4:3", "3:4", "4:5", "5:4", "9:21", "21:9") : o("16:9", "9:16", "1:1", "4:3", "3:4")), "16:9", { show: (p) => p.mode === "t2v" || p.mode === "r2v" }),
    sel("audio_setting", "Audio", o(["auto", "Model decides"], ["origin", "Keep original"]), "auto", { show: (p) => p.mode === "video-edit" }),
  ],
  ports: [
    pPrompt({ min: 1 }),
    pImg("image", "First frame", 1, { show: (p) => p.mode === "i2v", min: 1 }),
    pImg("refImages", "Reference images", (p) => (p.mode === "video-edit" ? 5 : 9), { show: (p) => p.mode === "r2v" || p.mode === "video-edit", min: (p) => (p.mode === "r2v" ? 1 : 0) }),
    pVid("editVideo", "Video to edit", 1, { show: (p) => p.mode === "video-edit", min: 1 }),
  ],
  build: async (p, i, c) => ({
    mode: p.mode, model_version: p.mode === "video-edit" ? "1.0" : p.model_version, prompt: c.prompt, image_url: p.mode === "i2v" ? first(i.image) : undefined,
    reference_image_urls: p.mode === "r2v" || p.mode === "video-edit" ? i.refImages : undefined, edit_video_url: p.mode === "video-edit" ? first(i.editVideo) : undefined,
    input_video_seconds: p.mode === "video-edit" && i.editVideo[0] ? Math.round(await c.duration(i.editVideo[0])) || undefined : undefined,
    duration: p.mode === "video-edit" ? undefined : String(p.duration), resolution: p.resolution, ratio: p.mode === "t2v" || p.mode === "r2v" ? p.ratio : undefined,
    audio_setting: p.mode === "video-edit" ? p.audio_setting : undefined,
  }),
};

/* ───────────────────────── HappyWan ───────────────────────── */
/**
 * Alibaba HappyWan, exposed as the compatible model alias `happy-wan`: text, first/last frame, up to 70
 * references (50 images · 10 videos · 10 audio), video edit and video extend, 2–45 s with
 * native audio. Frames and references are mutually exclusive at the provider — the mode
 * select keeps them apart, so a node can never send a request the API refuses.
 */
const happywan: ModelDef = {
  id: "happy-wan", name: "HappyWan", group: "HappyWan", kind: "video", out: ["video"], badge: "45s · 70 refs",
  desc: "Alibaba HappyWan: text, first/last frame or up to 70 references, plus video edit & extend, 2–45s with audio.",
  endpoint: "/v1/happyWanVideo/start", detail: (id) => `/v1/happyWanVideo/${id}`,
  // The compatible endpoint truncates prompts to 20,000 characters rather than refusing them.
  textLimits: [{ key: "prompt", max: 20000, source: "HappyWan" }],
  fields: [
    sel("mode", "Mode", o(
      ["text-to-video", "Text → Video"],
      ["image-to-video", "Image → Video"],
      ["reference-to-video", "Reference → Video"],
      ["video-edit", "Video edit"],
      ["video-extend", "Video extend"],
    ), "text-to-video", { full: true }),
    sld("duration", "Duration", 2, 45, 5, { unit: "s", show: (p) => p.mode !== "video-edit" }),
    sel("resolution", "Resolution", o("480P", "720P", "1080P"), "1080P"),
    sel("ratio", "Aspect ratio", o("adaptive", ...RATIOS), "adaptive", { show: (p) => p.mode !== "video-edit" }),
    tog("audio", "Generate audio", true),
  ],
  ports: [
    pPrompt({ min: 1, hint: "Reference assets in the prompt as [Image 1], [Video 1], [Audio 1]… · up to 20,000 characters" }),
    pImg("firstFrame", "First frame", 1, { show: (p) => p.mode === "image-to-video" }),
    pImg("lastFrame", "Last frame", 1, { show: (p) => p.mode === "image-to-video" }),
    pImg("refImages", "Reference images", 50, { show: (p) => p.mode === "reference-to-video" }),
    pVid("refVideos", "Reference videos", 10, { show: (p) => p.mode === "reference-to-video" }),
    pAud("refAudios", "Reference audio", 10, { show: (p) => p.mode === "reference-to-video" }),
    pVid("editVideo", "Video to edit / extend", 1, { show: (p) => p.mode === "video-edit" || p.mode === "video-extend", min: 1 }),
  ],
  validate: (p, i) => {
    if (p.mode === "image-to-video" && !first(i.firstFrame) && !first(i.lastFrame)) return "Image → Video needs a first or last frame.";
    if (p.mode === "reference-to-video" && !i.refImages.length && !i.refVideos.length && !i.refAudios.length) return "Reference mode needs at least one reference asset.";
    if ((p.mode === "video-edit" || p.mode === "video-extend") && !first(i.editVideo)) return "Video edit / extend needs a source video.";
  },
  build: (p, i, c) => {
    const mode = String(p.mode);
    const media: { type: string; url: string }[] = [];
    if (mode === "image-to-video") {
      // The provider accepts a first frame, a last frame, or both — in that order.
      const a = first(i.firstFrame); const b = first(i.lastFrame);
      if (a) media.push({ type: "first_frame", url: a });
      if (b) media.push({ type: "last_frame", url: b });
    } else if (mode === "reference-to-video") {
      // Ordered by type: the prompt calls them [Image 1]…[Video 1]…[Audio 1]…
      for (const url of i.refImages) media.push({ type: "reference_image", url });
      for (const url of i.refVideos) media.push({ type: "reference_video", url });
      for (const url of i.refAudios) media.push({ type: "reference_audio", url });
    } else if (mode === "video-edit" || mode === "video-extend") {
      const url = first(i.editVideo);
      if (url) media.push({ type: "reference_video", url });
    }
    return {
      model: "happy-wan",
      input: { prompt: c.prompt, media },
      parameters: {
        reference_task_type: mode === "reference-to-video" ? "reference" : mode === "video-edit" ? "edit" : mode === "video-extend" ? "extend" : "auto",
        resolution: p.resolution,
        // Edits must be adaptive and carry no duration — the output follows the source video.
        ratio: mode === "video-edit" ? "adaptive" : p.ratio,
        ...(mode === "video-edit" ? {} : { duration: Number(p.duration) }),
        audio: !!p.audio,
      },
    };
  },
};

/* ───────────────────────── Veo / Grok / Hailuo / MiniMax ───────────────────────── */
const veo: ModelDef = {
  id: "veo-3.1", name: "Veo 3.1", group: "Google", kind: "video", out: ["video"], badge: "Audio",
  desc: "Google DeepMind Veo 3.1: text, first/last frames, up to 3 references.",
  endpoint: "/v1/veoVideo/start", detail: (id) => `/v1/veoVideo/${id}`,
  // A2E's Veo API reference states no maximum; its model page counters at 500, which is the number
  // this enforces.
  textLimits: [{ key: "prompt", max: 500, source: "Veo" }],
  fields: [
    sel("generationType", "Mode", o(["TEXT_2_VIDEO", "Text → Video"], ["FIRST_AND_LAST_FRAMES_2_VIDEO", "First / Last frames"], ["REFERENCE_2_VIDEO", "Reference images"]), "TEXT_2_VIDEO", { full: true }),
    sel("model", "Model", o(["veo3_fast", "Veo 3.1 Fast"], ["veo3", "Veo 3.1 Quality"]), "veo3_fast"),
    sel("aspectRatio", "Aspect ratio", o("Auto", "16:9", "9:16"), "Auto"),
    txt("watermark", "Custom overlay text", { adv: true, full: true, hint: "Your own label on the clip. It does not remove the free-plan watermark." }),
  ],
  ports: [
    pPrompt(),
    pImg("firstFrame", "First frame", 1, { show: (p) => p.generationType === "FIRST_AND_LAST_FRAMES_2_VIDEO", min: 1 }),
    pImg("lastFrame", "Last frame", 1, { show: (p) => p.generationType === "FIRST_AND_LAST_FRAMES_2_VIDEO" }),
    pImg("refImages", "Reference images", 3, { show: (p) => p.generationType === "REFERENCE_2_VIDEO", min: 1 }),
  ],
  build: (p, i, c) => ({
    generationType: p.generationType, prompt: c.prompt, model: p.model, aspectRatio: p.aspectRatio, watermark: p.watermark,
    imageUrls: p.generationType === "FIRST_AND_LAST_FRAMES_2_VIDEO" ? [...i.firstFrame.slice(0, 1), ...i.lastFrame.slice(0, 1)] : p.generationType === "REFERENCE_2_VIDEO" ? i.refImages : undefined,
  }),
};

const grok: ModelDef = {
  id: "grok-video", name: "Grok Imagine Video", group: "xAI", kind: "video", out: ["video"],
  desc: "Text-to-video and image-to-video (legacy + 1.5). 6 / 10 / 15 s.",
  endpoint: "/v1/grokVideo/start", detail: (id) => `/v1/grokVideo/${id}`,
  textLimits: [{ key: "prompt", max: 5000, source: "Grok" }],
  fields: [
    sel("model_version", "Version", o(["legacy", "Legacy"], ["1.5", "1.5 (image only)"]), "legacy"),
    sel("model_type", "Mode", (p) => (p.model_version === "1.5" ? o(["image-to-video", "Image → Video"]) : o(["text-to-video", "Text → Video"], ["image-to-video", "Image → Video"])), "text-to-video"),
    sel("mode", "Style", o("fun", "normal", "spicy"), "normal"),
    sel("duration", "Duration", o(["6", "6s"], ["10", "10s"], ["15", "15s"]), "6"),
    sel("aspect_ratio", "Aspect ratio", o("auto", "16:9", "9:16", "1:1", "4:3", "3:4", "3:2", "2:3"), "16:9"),
    sel("resolution", "Resolution", o("480p", "720p"), "720p"),
    tog("nsfw_checker", "NSFW checker (1.5)", false, { adv: true, show: (p) => p.model_version === "1.5" }),
  ],
  ports: [pPrompt(), pImg("images", "Images", 7, { show: (p) => p.model_type === "image-to-video" || p.model_version === "1.5", min: 1 })],
  build: (p, i, c) => ({
    model_type: p.model_version === "1.5" ? "image-to-video" : p.model_type, model_version: p.model_version, prompt: c.prompt, mode: p.mode,
    image_urls: p.model_type === "image-to-video" || p.model_version === "1.5" ? i.images : undefined,
    aspect_ratio: p.aspect_ratio === "auto" && p.model_version !== "1.5" && p.model_type !== "image-to-video" ? "16:9" : p.aspect_ratio,
    duration: p.duration,
    resolution: p.resolution, nsfw_checker: p.model_version === "1.5" && p.nsfw_checker ? true : undefined,
  }),
};

const hailuo: ModelDef = {
  id: "hailuo-2.3", name: "Hailuo 2.3", group: "MiniMax", kind: "video", out: ["video"],
  desc: "MiniMax Hailuo image-to-video, standard / pro, 768P–1080P.",
  endpoint: "/v1/hailuoVideo/start", detail: (id) => `/v1/hailuoVideo/${id}`,
  textLimits: [{ key: "prompt", max: 5000, source: "Hailuo" }],
  fields: [
    sel("model", "Tier", o("standard", "pro"), "standard"),
    sel("duration", "Duration", o(["6", "6s"], ["10", "10s"]), "6"),
    sel("resolution", "Resolution", (p) => (p.duration === "10" ? o("768P") : o("768P", "1080P")), "768P"),
  ],
  ports: [pPrompt({ min: 1 }), pImg("image", "Image", 1, { min: 1 })],
  validate: (p, i) => {
    const img = first(i.image);
    if (i.image.length && !String(img ?? "").trim()) return "Hailuo 2.3 requires a non-blank image URL.";
    if (String(p.duration) === "10" && p.resolution === "1080P") {
      return "Hailuo 2.3 does not support 1080P at 10s. Choose 768P or 6s.";
    }
  },
  build: (p, i, c) => ({
    prompt: c.prompt,
    image_url: first(i.image),
    model: p.model,
    duration: String(p.duration),
    resolution: p.resolution,
  }),
};

const minimaxH3: ModelDef = {
  id: "minimax-h3", name: "MiniMax H3", group: "MiniMax", kind: "video", out: ["video"], badge: "12 refs · 2K",
  desc: "Text, first/last frame, and reference (9 img · 3 vid · 3 audio). 4–15s, up to 2K.",
  endpoint: "/v1/minimaxH3Video/start", detail: (id) => `/v1/minimaxH3Video/${id}`,
  textLimits: [{ key: "prompt", max: 7000, source: "MiniMax H3" }],
  fields: [
    sel("mode", "Mode", o(["text-to-video", "Text → Video"], ["image-to-video", "First / Last frame"], ["reference-to-video", "Reference"]), "text-to-video", { full: true }),
    sel("resolution", "Resolution", o("768P", "2K"), "2K"),
    dur("minimax-h3", 15, 10),
    sel("aspect_ratio", "Aspect ratio", (p) => (p.mode === "reference-to-video" ? o("adaptive", ...RATIOS) : o(...RATIOS)), "16:9", { show: (p) => p.mode !== "image-to-video" }),
  ],
  ports: [
    pPrompt({ min: 1 }),
    pImg("firstFrame", "First frame", 1, { show: (p) => p.mode === "image-to-video", min: 1 }),
    pImg("lastFrame", "Last frame", 1, { show: (p) => p.mode === "image-to-video" }),
    pImg("refImages", "Reference images", 9, { show: (p) => p.mode === "reference-to-video" }),
    pVid("refVideos", "Reference videos", 3, { show: (p) => p.mode === "reference-to-video", hint: "768P: each 2–15s, total ≤15s" }),
    pAud("refAudios", "Reference audio", 3, { show: (p) => p.mode === "reference-to-video" }),
  ],
  validate: (p, i) => {
    if (p.mode === "reference-to-video") {
      const n = i.refImages.length + i.refVideos.length + i.refAudios.length;
      if (!n) return "Reference mode needs at least one asset.";
      if (n > 12) return `At most 12 reference files (${n}).`;
    }
  },
  build: (p, i, c) => ({
    mode: p.mode, prompt: c.prompt, resolution: p.resolution, duration: String(p.duration),
    aspect_ratio: p.mode === "image-to-video" ? undefined : p.aspect_ratio,
    first_frame_url: p.mode === "image-to-video" ? first(i.firstFrame) : undefined, last_frame_url: p.mode === "image-to-video" ? first(i.lastFrame) : undefined,
    reference_image_urls: p.mode === "reference-to-video" ? i.refImages : undefined, reference_video_urls: p.mode === "reference-to-video" ? i.refVideos : undefined,
    reference_audio_urls: p.mode === "reference-to-video" ? i.refAudios : undefined,
  }),
};

/* ───────────────────────── A2E native ───────────────────────── */
const a2eVideo: ModelDef = {
  id: "a2e-video", name: "A2E Video", group: "A2E", kind: "video", out: ["video"], badge: "v1 · v2 · Flash",
  desc: "A2E video v1 / v2 / v2 Flash — prompt-only text→video (v2 / Flash), image→video, reference and extend. Up to 8 outputs.",
  endpoint: "/v1/userImage2Video/start", detail: (id) => `/v1/userImage2Video/${id}`,
  // Published on A2E's own image-to-video screen as `Prompt 0/2000` and `Negative Prompt 0/200`, and
  // stated in the API reference for text and reference modes. Over the limit A2E truncates — it does
  // not reject — so a prompt that is too long loses its ending without saying so, which is exactly
  // the failure a warning is for.
  textLimits: [
    { key: "prompt", max: 2000, source: "A2E", truncates: true },
    // Published on A2E's screen as "Negative Prompt 0/200"; over the limit it truncates like
    // the main prompt rather than rejecting.
    { key: "negative_prompt", max: 200, source: "A2E", truncates: true },
  ],
  fields: [
    // These are upstream model-version identifiers. Price is estimated separately from the
    // selected request and Cheap.dev's live USD catalog, never from a baked-in credit label.
    sel("model_version", "Model", o(["a2e", "A2E v1"], ["a2e-v2", "A2E v2"], ["a2e-v2-flash", "A2E v2 Flash"]), "a2e-v2", { full: true }),
    sel("gmode", "Mode", (p) => (p.model_version === "a2e"
      ? o(["image-to-video", "Image → Video"], ["reference-to-video", "Reference"], ["first-last-frame", "First + Last frame"], ["extend-video", "Extend video"])
      : o(["image-to-video", "Image → Video"], ["text-to-video", "Text → Video"], ["reference-to-video", "Reference"], ["first-last-frame", "First + Last frame"], ["extend-video", "Extend video"])), "image-to-video", { full: true }),
    sld("video_time", "Duration", 3, 20, 5, { unit: "s", show: (p) => p.gmode === "image-to-video" || p.gmode === "first-last-frame" }),
    sld("video_time_ext", "Duration", 5, 20, 5, { unit: "s", show: (p) => p.gmode === "extend-video" }),
    // 20 s is a real option: the node's own validation accepts 3–20 s for image-to-video and
    // first-last-frame, and 5–20 s when extending, so the control must offer it or those lengths are
    // reachable only by a value the UI never shows. Text mode keeps 5/10/15 — A2E rejects 20 there.
    sel("video_time_sel", "Duration", (p) => (p.gmode === "text-to-video" ? o(["5", "5s"], ["10", "10s"], ["15", "15s"]) : o(["3", "3s"], ["4", "4s"], ["5", "5s"], ["10", "10s"], ["15", "15s"])), "5", { show: (p) => p.gmode === "text-to-video" || p.gmode === "reference-to-video" }),
    sel("aspect_ratio", "Aspect ratio", o("1:1", "2:3", "3:2", "3:4", "4:3", "9:16", "16:9", "21:9"), "16:9", { show: (p) => p.gmode === "text-to-video" || p.gmode === "reference-to-video" }),
    sld("number_of_images", "Outputs", 1, 8, 1),
    tog("auto_add_audio", "Add audio", true, {
      disabled: (p) => p.model_version === "a2e",
      disabledValue: false,
      hint: (p) => (p.model_version === "a2e" ? "Off on v1" : "Native audio"),
    }),
    tog("extend_prompt", "Extend prompt", true),
    tog("skip_face_enhance", "Skip face enhance", false, { adv: true }),
    tog("force_generate", "Force generate", false, { adv: true, show: () => false, hint: "Generate even when A2E's content check would hold the job" }),
  ],
  ports: [
    // A2E video is image-driven: a source frame is mandatory except when extending a clip.
    pPrompt({ min: (p) => (p.gmode === "text-to-video" || p.gmode === "reference-to-video" ? 1 : 0) }),
    // A text port rather than a plain field: the 0/200 counter and the over-limit strip both
    // read through `textKey`, and a wired prompt parser can feed it like any other text box.
    pTxt("negative_prompt", "Negative prompt", 1, { textKey: "negative_prompt", min: 0, hint: "0/200 — A2E truncates past 200 characters; applies in every mode" }),
    pImg("image", "Start image", 1, {
      show: (p) => p.gmode === "image-to-video" || p.gmode === "first-last-frame" || p.gmode === "extend-video",
      min: (p) => (p.gmode === "extend-video" ? 0 : 1),
      hint: (p) => (p.gmode === "extend-video" ? "Optional — overrides the opening frame" : "Required for this mode — A2E animates this frame"),
    }),
    pImg("endImage", "End image", 1, { show: (p) => p.gmode === "first-last-frame", min: 1, hint: "Required for First + Last frame" }),
    pVid("startVideo", "Video to extend", 1, { show: (p) => p.gmode === "extend-video", min: 1, hint: "Required for Extend mode" }),
    pImg("refImages", "Reference images", 9, { show: (p) => p.gmode === "reference-to-video", hint: "Connect at least one image, video, or audio" }),
    pVid("refVideos", "Reference videos", 3, { show: (p) => p.gmode === "reference-to-video", hint: "Each 2–15s, total ≤15s" }),
    pAud("refAudios", "Reference audio", 3, { show: (p) => p.gmode === "reference-to-video", hint: "Each 2–15s, total ≤15s" }),
  ],
  validate: (p, i) => {
    const g = p.gmode as string;
    if (g === "text-to-video" && p.model_version === "a2e") {
      return "A2E v1 does not support Text → Video — switch Model to A2E v2 or A2E v2 Flash, or choose Image → Video.";
    }
    // A2E accepts a fixed set of lengths per mode and rejects anything else with a bare
    // "Validation Failed" — catch it here so the message names the actual problem.
    const t = Number(g === "extend-video" ? p.video_time_ext : g === "text-to-video" || g === "reference-to-video" ? p.video_time_sel : p.video_time);
    if (g === "reference-to-video" && ![3, 4, 5, 10, 15].includes(t)) return `Reference mode accepts 3, 4, 5, 10 or 15 seconds (got ${t}).`;
    if (g === "text-to-video" && ![5, 10, 15].includes(t)) return `Text mode accepts 5, 10 or 15 seconds (got ${t}).`;
    if (g === "extend-video" && (t < 5 || t > 20)) return `Extend mode accepts 5–20 seconds (got ${t}).`;
    if ((g === "image-to-video" || g === "first-last-frame") && (t < 3 || t > 20)) return `Duration must be 3–20 seconds (got ${t}).`;
    // A2E has no text-only video path: every mode needs visual input. Catch it here so the
    // node fails immediately with a useful sentence instead of a 400 from the API.
    if (g === "image-to-video" && !i.image?.length) return "Connect a start image — A2E video is image-to-video, it cannot generate from a prompt alone.";
    if (g === "first-last-frame" && !i.image?.length) return "First + last frame mode needs a start image (and an end image).";
    if (g === "first-last-frame" && !i.endImage?.length) return "First + last frame mode needs an end image.";
    if (g === "extend-video" && !i.startVideo?.length) return "Extend mode needs a video to extend.";
    if (g === "reference-to-video") {
      const n = (i.refImages?.length ?? 0) + (i.refVideos?.length ?? 0) + (i.refAudios?.length ?? 0);
      if (!n) return "Reference mode needs at least one asset.";
      if (n > 12) return `At most 12 reference assets (${n}).`;
    }
  },
  build: async (p, i, c) => {
    const g = p.gmode as string;
    const b: Record<string, any> = {
      model_version: p.model_version, prompt: c.prompt, extend_prompt: !!p.extend_prompt,
      // A2E v1 rejects automatic audio on the API (AUTO_AUDIO_WEB_ONLY); force it off so v1 runs
      // cleanly and matches the base image-to-video USD rate.
      number_of_images: p.number_of_images, auto_add_audio: p.model_version === "a2e" ? false : !!p.auto_add_audio, force_generate: !!p.force_generate,
      generation_mode: g === "text-to-video" ? "text-to-video" : g === "reference-to-video" ? "reference-to-video" : "image-to-video",
    };
    if (String(p.negative_prompt ?? "").trim()) b.negative_prompt = String(p.negative_prompt).trim();
    if (p.skip_face_enhance) b.skip_face_enhance = true;
    if (g === "first-last-frame") b.model_type = "FLF2V";
    if (g === "image-to-video" || g === "first-last-frame" || g === "extend-video") b.image_url = first(i.image);
    if (g === "first-last-frame") b.end_image_url = first(i.endImage);
    if (g === "extend-video") b.starting_video_url = first(i.startVideo);
    b.video_time = Number(g === "extend-video" ? p.video_time_ext : g === "text-to-video" || g === "reference-to-video" ? p.video_time_sel : p.video_time);
    if (g === "text-to-video") b.generation_params = { aspect_ratio: p.aspect_ratio };
    if (g === "reference-to-video") {
      const assets: any[] = [];
      i.refImages.forEach((url, n) => assets.push({ asset_id: `image_${n + 1}`, type: "image", url }));
      for (const [n, url] of i.refVideos.entries()) assets.push({ asset_id: `video_${n + 1}`, type: "video", url });
      for (const [n, url] of i.refAudios.entries()) assets.push({ asset_id: `audio_${n + 1}`, type: "audio", url, duration_seconds: Math.min(15, Math.max(2, Math.round(await c.duration(url)) || 5)) });
      b.generation_params = { aspect_ratio: p.aspect_ratio, reference_assets: assets };
    }
    return b;
  },
};

/**
 * Seedance 1.5 Pro (`POST /v1/seedanceVideo/start`, BytePlus ModelArk): text-to-video and
 * image-to-video, where first + last frames are image-to-video with both `image_url` and
 * `end_image_url` (the server normalises that pair into first-last-frames). Duration is the
 * string enum `"5" | "10"`; audio doubles the per-second rate (`seedance_audio_multiplier`).
 */
const seedance15: ModelDef = {
  id: "seedance-1.5", name: "Seedance 1.5", group: "Seedance", kind: "video", out: ["video"],
  badge: "BytePlus", desc: "Seedance 1.5 Pro: text/image video with first + last frames, 5 or 10s at 480p/720p.",
  endpoint: "/v1/seedanceVideo/start", detail: (id) => `/v1/seedanceVideo/${id}`,
  textLimits: SEEDANCE_LIMITS,
  fields: [
    sel("mode", "Mode", o(["text-to-video", "Text → Video"], ["image-to-video", "Image → Video"]), "text-to-video", { full: true }),
    sel("duration", "Duration", o(["5", "5s"], ["10", "10s"]), "5"),
    sel("resolution", "Resolution (billed/s)", o("480p", "720p"), "720p"),
    sel("aspect_ratio", "Aspect ratio", o("16:9", "9:16", "1:1"), "16:9"),
    tog("camera_fixed", "Fixed camera", false),
    tog("generate_audio", "Generate audio (×2 rate)", false),
  ],
  ports: [
    pPrompt({ min: 1, hint: "First + last frame: wire the start image, then the end image below" }),
    pImg("image", "First frame", 1, { show: (p) => p.mode === "image-to-video", min: 1 }),
    pImg("endImage", "Last frame (optional)", 1, { show: (p) => p.mode === "image-to-video" }),
  ],
  build: (p, i, c) => {
    const b: Record<string, any> = {
      mode: p.mode, prompt: c.prompt, duration: p.duration, aspect_ratio: p.aspect_ratio,
      resolution: p.resolution, camera_fixed: !!p.camera_fixed, generate_audio: !!p.generate_audio,
    };
    if (p.mode === "image-to-video") {
      b.image_url = first(i.image);
      const end = first(i.endImage);
      if (end) b.end_image_url = end;
    }
    return b;
  },
};

export const VIDEO_MODELS: ModelDef[] = [
  seedance2({ id: "seedance-2.5", name: "Seedance 2.5", versions: [["2.5", "Seedance 2.5"]], def: "2.5", badge: "30 img · 10 vid · 10 aud", desc: "Flagship: up to 30s, 4K, edit & extend, 30 image + 10 video + 10 audio references." }),
  seedance2({ id: "seedance-2.5-flash", name: "Seedance 2.5 Flash", versions: [["2.5-flash", "Seedance 2.5 Flash"]], def: "2.5-flash", badge: "10 img · 5 vid · 5 aud", desc: "Faster 2.5: 480p/720p, up to 30s, 10 image + 5 video + 5 audio references." }),
  seedance2({ id: "seedance-2.0", name: "Seedance 2.0", versions: [["standard", "Standard"], ["fast", "Fast"], ["mini", "Mini"]], def: "standard", badge: "9 img · 3 vid · 3 aud", desc: "Seedance 2.0 standard / fast / mini, up to 15s, 9 image + 3 video + 3 audio references." }),
  seedance15,
  kling4, kling45, klingLegacy("3.0"), klingLegacy("2.6"), klingOmni,
  wan30, wan27,
  wanI2V({
    id: "wan-2.6",
    name: "Wan 2.6",
    desc: "Image-to-video, 5/10/15s at 720p/1080p, native audio. Flash variant included.",
    models: [["wan2.6-i2v", "Wan 2.6"], ["wan2.6-i2v-flash", "Wan 2.6 Flash"]],
    def: "wan2.6-i2v",
    resolutions: ["720p", "1080p"],
  }),
  wan26R2V,
  wanI2V({ id: "wan-2.5", name: "Wan 2.5", desc: "Wan 2.5 preview image-to-video, 5 or 10s.", models: [["wan2.5-i2v-preview", "Wan 2.5"]], def: "wan2.5-i2v-preview", durations: [["5", "5s"], ["10", "10s"]] }),
  wanSpicy,
  happyhorse, happywan, veo, grok, hailuo, minimaxH3, a2eVideo, pixverseV7,
];
