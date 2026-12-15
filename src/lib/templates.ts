import type { Edge } from "@xyflow/react";
import type { FlowNode } from "./types";
import { makeNode, uid, type Workflow } from "./store";

const model = (modelId: string, x: number, y: number, params: Record<string, any> = {}, width = 340): FlowNode => {
  const n = makeNode("model", { x, y }, { modelId, width });
  n.data.params = { ...n.data.params, ...params };
  return n;
};
const prompt = (x: number, y: number, text: string, title?: string): FlowNode => {
  const n = makeNode("prompt", { x, y });
  n.data.text = text;
  if (title) n.data.title = title;
  return n;
};
const media = (x: number, y: number, m: "image" | "video" | "audio", title: string): FlowNode => {
  const n = makeNode("media", { x, y }, { media: m });
  n.data.title = title;
  return n;
};
const note = (x: number, y: number, text: string, w = 280, h = 170): FlowNode => {
  const n = makeNode("note", { x, y });
  n.data.text = text;
  n.width = w;
  n.height = h;
  return n;
};
const link = (s: FlowNode, t: FlowNode, handle: string): Edge => ({ id: `e-${uid()}`, source: s.id, sourceHandle: "out", target: t.id, targetHandle: handle });
const preview = (x: number, y: number) => makeNode("preview", { x, y });

export interface Template { id: string; name: string; desc: string; tags: string[]; build: () => Workflow }

/**
 * The canvas a first-time visitor lands on.
 *
 * Referenced by id, not by position. Before, `App` opened `TEMPLATES[0]`, which meant reordering
 * the list silently changed what every new user saw — a surprising way to make that decision.
 */
export const DEFAULT_TEMPLATE_ID = "a2e-starter";

export const TEMPLATES: Template[] = [
  {
    id: "a2e-starter", name: "A2E starter · image → video", tags: ["A2E Image", "A2E Video"],
    desc: "The default canvas: prompt into A2E Image, then animate the frame with A2E Video. Both are A2E's own models, so a new account can run it immediately.",
    build: () => {
      const p1 = prompt(0, 0, "A red fox curled asleep in fresh snow, soft overcast light, shallow depth of field, photographic", "Image prompt");
      const p2 = prompt(0, 330, "The fox lifts its head and looks toward the camera. Gentle drift-in, falling snow, natural movement.", "Motion prompt");
      const img = model("a2e-image", 420, -30, { model_type: "a2e-v3", aspect_ratio: "16:9", resolution: "1080P" });
      const vid = model("a2e-video", 860, -30, { model_version: "a2e-v2", gmode: "image-to-video", video_time: 5 });
      const pv = preview(1300, 0);
      const n = note(420, -250, "Both nodes are A2E's own models — A2E Image (v1 / v2 / v3 / Z-Image) and A2E Video (v2 / v2 Flash). Add a key and press Run, or swap in any other model from the library.", 340, 150);
      return {
        name: "A2E starter",
        nodes: [p1, p2, img, vid, pv, n],
        edges: [link(p1, img, "prompt"), link(img, vid, "image"), link(p2, vid, "prompt"), link(vid, pv, "in")],
      };
    },
  },
  {
    id: "t2i2v", name: "Text → Image → Video", tags: ["Nano Banana Pro", "Kling 3.0"],
    desc: "Generate a key frame with Nano Banana Pro, then animate it with Kling 3.0.",
    build: () => {
      const p1 = prompt(0, 0, "A lone astronaut walking through a glowing bamboo forest at dusk, cinematic lighting, 35mm film", "Key-frame prompt");
      const p2 = prompt(0, 330, "Slow dolly-in. The astronaut turns toward the camera as fireflies drift through the air.", "Motion prompt");
      const img = model("nano-banana", 420, -30, { model: "nano-banana-pro", aspect_ratio: "16:9" });
      const vid = model("kling-3.0", 860, -30, { mode: "image-to-video", duration: 5 });
      const pv = preview(1300, 0);
      return { name: "Text → Image → Video", nodes: [p1, p2, img, vid, pv], edges: [link(p1, img, "prompt"), link(img, vid, "image"), link(p2, vid, "prompt"), link(vid, pv, "in")] };
    },
  },
  {
    id: "seedance-multiref", name: "Seedance 2.5 · multi-reference", tags: ["30 images", "10 videos", "10 audio"],
    desc: "Reference mode with image, video and audio sets. Connect as many as the model allows.",
    build: () => {
      const imgs = media(0, 0, "image", "Reference images (≤30)");
      const vids = media(0, 330, "video", "Reference videos (≤10)");
      const auds = media(0, 590, "audio", "Reference audio (≤10)");
      const p = prompt(0, 800, "[Image 1] walks through the city from [Video 1], matching the energy of [Audio 1]. Cinematic, handheld camera.", "Prompt");
      const sd = model("seedance-2.5", 440, 0, { mode: "reference", duration: 10, resolution: "720p", aspect_ratio: "16:9" });
      const pv = preview(900, 0);
      const n = note(440, -230, "Seedance 2.5 reference mode accepts up to 30 images, 10 videos and 10 audio clips (combined video ≤ 30s). Add files or URLs on the left.", 340, 150);
      return { name: "Seedance 2.5 multi-reference", nodes: [imgs, vids, auds, p, sd, pv, n], edges: [link(imgs, sd, "refImages"), link(vids, sd, "refVideos"), link(auds, sd, "refAudios"), link(p, sd, "prompt"), link(sd, pv, "in")] };
    },
  },
  {
    id: "compare", name: "Compare video models", tags: ["Seedance 2.5", "Kling 3.0", "Wan 3.0"],
    desc: "Animate one image with three different models using one shared prompt.",
    build: () => {
      const img = media(0, 0, "image", "Start frame");
      const p = prompt(0, 300, "The camera slowly pushes in while the subject looks up and smiles. Soft natural light.", "Shared prompt");
      const a = model("seedance-2.5", 440, -40, { mode: "image-to-video", duration: 5 });
      const b = model("kling-3.0", 880, -40, { mode: "image-to-video", duration: 5 });
      const c = model("wan-3.0", 1320, -40, { mode: "first-frame", duration: 5, resolution: "720P" });
      const pa = preview(440, 760), pb = preview(880, 760), pc = preview(1320, 760);
      return {
        name: "Compare video models",
        nodes: [img, p, a, b, c, pa, pb, pc],
        edges: [link(img, a, "image"), link(img, b, "image"), link(img, c, "firstFrame"), link(p, a, "prompt"), link(p, b, "prompt"), link(p, c, "prompt"), link(a, pa, "in"), link(b, pb, "in"), link(c, pc, "in")],
      };
    },
  },
  {
    id: "presenter", name: "Talking presenter", tags: ["TTS", "Talking Photo"],
    desc: "Write a script, voice it with TTS and animate a portrait to speak it.",
    build: () => {
      const script = prompt(0, 0, "Hi! Welcome to our channel. Today I'll show you how to build amazing videos with AI.", "Script");
      const tts = model("tts", 400, -20, { country: "en", region: "US" });
      const photo = media(0, 330, "image", "Portrait");
      const tp = model("talking-photo", 800, 60, { product_version: "v1" });
      const pv = preview(1240, 60);
      return { name: "Talking presenter", nodes: [script, tts, photo, tp, pv], edges: [link(script, tts, "prompt"), link(tts, tp, "audio"), link(photo, tp, "image"), link(tp, pv, "in")] };
    },
  },
  {
    id: "edit-chain", name: "Edit → Upscale → Animate", tags: ["GPT Image", "Upscale", "Seedance"],
    desc: "Edit a photo with GPT Image, upscale it, then bring it to life.",
    build: () => {
      const photo = media(0, 0, "image", "Source photo");
      const p = prompt(0, 300, "Turn this into a golden-hour cinematic shot, keep the subject identical.", "Edit instruction");
      const edit = model("gpt-image", 420, -20, { model: "gpt-image-2.6-flare", aspect_ratio: "16:9" });
      const up = model("upscale", 860, 60, { model_version: "kie_image", upscale_factor: "2" });
      const mv = model("seedance-2.5", 1280, -20, { mode: "image-to-video", duration: 6 });
      const pv = preview(1720, 0);
      return { name: "Edit → Upscale → Animate", nodes: [photo, p, edit, up, mv, pv], edges: [link(photo, edit, "images"), link(p, edit, "prompt"), link(edit, up, "source"), link(up, mv, "image"), link(mv, pv, "in")] };
    },
  },
  {
    id: "character-reference-video", name: "Character reference → video", tags: ["Character profile", "Wan 2.6"],
    desc: "Keep a named character profile reusable across a workflow: add reference images and a description, then connect it to a reference-aware video model.",
    build: () => {
      const character = makeNode("character", { x: 0, y: 0 });
      character.data.title = "Mina · character profile";
      character.data.description = "A young woman with short silver hair, vivid green eyes, a small crescent-shaped scar on her left cheek, and a calm, confident expression. Keep her facial features and appearance consistent.";
      const scene = prompt(0, 390, "She walks through a quiet neon-lit street after rain, glances toward camera, then smiles. Slow cinematic push-in, natural movement.", "Scene + motion");
      const video = model("wan-2.6", 520, 40);
      const out = preview(980, 40);
      const n = note(520, -240, "Add one or more reference images to the Character profile. Its description joins the scene prompt, and its images can feed compatible image/reference inputs. This is reference-based guidance, not a native trained Soul ID.", 360, 170);
      return {
        name: "Character reference → video",
        nodes: [character, scene, video, out, n],
        edges: [link(character, scene, "in"), link(character, video, "image"), link(scene, video, "prompt"), link(video, out, "in")],
      };
    },
  },
  {
    id: "a2e-chain",
    name: "A2E chain · image → video → 4K upscale",
    tags: ["A2E Image", "A2E Video", "AI Upscale"],
    desc: "One cinematic scene through all three A2E stages: A2E Image v3 renders the frame, A2E Video v2 animates it with native audio, and AI Upscale V2 delivers 4K. Swap in your own scene and run the chain end to end.",
    build: () => {
      const scene = prompt(0, 80, "A breathtaking cinematic wide-angle shot of an ancient mystical city carved into the face of towering obsidian cliffs at the edge of a vast ocean. The city glows with warm amber lantern light emanating from thousands of arched windows and winding stone bridges that spiral upward along the cliff face. Waterfalls cascade from the upper city tiers, catching the dying sunlight in prismatic ribbons of orange, violet, and gold before disappearing into the mist far below. A lone cloaked figure stands on a stone observation platform at the cliff's edge, silhouetted against the glow. Volumetric light, atmospheric haze, photorealistic detail, cinematic color grading.", "Scene prompt");
      const motion = prompt(830, -300, "Begin with an ultra-slow push-in dolly movement toward the cloaked figure on the observation platform, taking approximately 4 seconds to close in slightly. Hold for a beat as lantern light flickers across the cliff face and the waterfalls churn, then drift slowly to the right to reveal more of the spiraling bridges and the ocean horizon across the remaining 8 seconds. The cloak shifts gently in the wind, water moves continuously, distant birds pass through frame. Natural motion blur, stable camera, no cuts.", "Motion prompt");
      const img = model("a2e-image", 430, 20, { model_type: "a2e-v3", aspect_ratio: "16:9", resolution: "1080P", max_images: 1 });
      const vid = model("a2e-video", 1250, -220, { model_version: "a2e-v2", gmode: "image-to-video", video_time: 8, number_of_images: 1, auto_add_audio: true, extend_prompt: true });
      const up = model("upscale", 1690, -240, { model_version: "v2", mediakit_resolution: "4k" });
      return {
        name: "A2E chain · image → video → 4K upscale",
        nodes: [scene, motion, img, vid, up],
        edges: [link(scene, img, "prompt"), link(motion, vid, "prompt"), link(img, vid, "image"), link(vid, up, "source")],
      };
    },
  },
  { id: "blank", name: "Blank canvas", tags: [], desc: "Start from scratch.", build: () => ({ name: "Untitled workflow", nodes: [], edges: [] }) },
];
