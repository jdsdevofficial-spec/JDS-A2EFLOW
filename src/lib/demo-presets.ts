import type { Workflow } from "./store";
import { TEMPLATES } from "./templates";
import type { MediaItem } from "./media";
import type { Result } from "./types";
import { lockPresetWorkflow } from "./demoMode";

/**
 * Setup demos for the public /demo canvas: working graphs with the prompts
 * already written and sample media already sitting on the nodes, so a
 * visitor sees a populated canvas in one click.
 *
 * Honesty rules baked in: every sample file is named "sample…" and the one
 * video clip carries its credit (Big Buck Bunny © Blender Foundation,
 * CC BY 3.0). The sample media is served from the deployed site. Runs on the
 * demo canvas are simulated (sample outputs, no API requests or charges); the same graphs
 * run for real on the visitor's own canvas. Every preset node is tagged
 * `demoLocked` — on /demo the preset stays in place and keeps working.
 */
const SITE = "https://a2eflow-jdsdev.vercel.app";

const sample = (path: string, name: string): MediaItem => ({
  id: `demo-${name}`,
  url: `${SITE}${path}`,
  name,
});

const decorate = (wf: Workflow, items: { media: "image" | "video" | "audio"; files: MediaItem[] }[]): Workflow => {
  for (const n of wf.nodes) {
    if (n.type !== "media") continue;
    const match = items.find((i) => i.media === n.data.media);
    if (match) n.data.items = [...((n.data.items as MediaItem[]) ?? []), ...match.files];
  }
  return lockPresetWorkflow(wf);
};

export interface DemoPreset {
  id: string;
  name: string;
  desc: string;
  build: () => Workflow;
  /**
   * Actual A2E model outputs (uploaded from real runs of these very models),
   * keyed by model id. When set, demo runs land these — each carrying the
   * "Actual A2E model output" label — instead of sample showcase media.
   */
  outputs?: Record<string, Result[]>;
}

export const DEMO_PRESETS: DemoPreset[] = [
  {
    id: "text-image-video-sample",
    name: "Text → Image → Video",
    desc: "A sample prompt flows through Nano Banana Pro and Kling 3.0. Demo runs are simulated.",
    build: () => lockPresetWorkflow(TEMPLATES.find((t) => t.id === "t2i2v")!.build()),
  },
  {
    id: "edit-chain-sample",
    name: "Edit → Upscale → Animate",
    desc: "An illustrative source image flows through an edit, upscale and video workflow. Demo runs are simulated.",
    build: () =>
      decorate(TEMPLATES.find((t) => t.id === "edit-chain")!.build(), [
        { media: "image", files: [sample("/showcase/sample-3.jpg", "sample-edit-source.jpg")] },
      ]),
  },
  {
    id: "compare-samples",
    name: "One image → three video models",
    desc: "A sample first frame and a shared prompt, wired into three video models. Press Run on any branch.",
    build: () =>
      decorate(TEMPLATES.find((t) => t.id === "compare")!.build(), [
        { media: "image", files: [sample("/showcase/sample-1.jpg", "sample-first-frame.jpg")] },
      ]),
  },
  {
    id: "multiref-samples",
    name: "Multi-reference with sample media",
    desc: "Seedance 2.5 reference mode with a sample image and a sample video clip already on the reference nodes. Sample clip: Big Buck Bunny © Blender Foundation, CC BY 3.0.",
    build: () =>
      decorate(TEMPLATES.find((t) => t.id === "seedance-multiref")!.build(), [
        {
          media: "image",
          files: [sample("/showcase/sample-2.jpg", "sample-reference.jpg")],
        },
        {
          media: "video",
          files: [sample("/showcase/sample-clip.mp4", "big-buck-bunny-sample.mp4 · CC-BY Blender")],
        },
      ]),
  },
  {
    id: "presenter-sample",
    name: "Talking presenter with a sample portrait",
    desc: "Script → TTS voice → a portrait that speaks, with a sample portrait already attached.",
    build: () =>
      decorate(TEMPLATES.find((t) => t.id === "presenter")!.build(), [
        { media: "image", files: [sample("/showcase/sample-4.jpg", "sample-portrait.jpg")] },
      ]),
  },
  {
    id: "a2e-chain-actual",
    name: "A2E chain · actual model outputs",
    desc: "A2E Image v3 → A2E Video v2 → AI Upscale V2. Each stage's output here is an actual A2E model output — a real file uploaded from a real run of that model — shown through a simulated demo run (no API request or charge).",
    build: () => lockPresetWorkflow(TEMPLATES.find((t) => t.id === "a2e-chain")!.build()),
    outputs: {
      "a2e-image": [{ type: "image", url: `${SITE}/showcase/a2e-image-v3-output.jpg`, label: "Actual A2E model output" }],
      "a2e-video": [{ type: "video", url: `${SITE}/showcase/a2e-video-v2-output.mp4`, label: "Actual A2E model output" }],
      upscale: [{ type: "video", url: `${SITE}/showcase/ai-upscale-v2-output.mp4`, label: "Actual A2E model output" }],
    },
  },
];

/**
 * Resolve a `?setup=<id>` deep link — the landing's "open this setup" CTAs
 * (e.g. /demo?setup=compare-samples) — to its preset. Unknown or missing ids
 * resolve to null so a stale link falls back to the default canvas instead of
 * failing the visit.
 */
export const presetFromSearch = (search: string): DemoPreset | null => {
  const id = new URLSearchParams(search).get("setup");
  if (!id) return null;
  return DEMO_PRESETS.find((p) => p.id === id) ?? null;
};

export const emptyWorkflow = (): Workflow => ({ name: "Empty canvas", nodes: [], edges: [] });
