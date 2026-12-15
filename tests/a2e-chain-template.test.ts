import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TEMPLATES } from "../src/lib/templates";
import { DEMO_PRESETS } from "../src/lib/demo-presets";
import { useStore } from "../src/lib/store";
import { buildRequest } from "../src/lib/build";

/**
 * The A2E chain template — the owner's own workflow (obsidian-city scene):
 * A2E Image v3 → A2E Video v2 (motion prompt wired in) → AI
 * Upscale V2. Its /demo setup is the one place where runs show **actual A2E
 * model outputs** — real files uploaded from real runs of these very models —
 * and every surface says so ("Actual A2E model output"), while the run itself
 * stays simulated and the rest of the demo keeps landing clearly-sample media.
 */

const posted: string[] = [];
let seq = 0;

vi.mock("../src/lib/api", () => ({
  DEFAULT_BASE: "https://cheap.dev",
  probeDuration: async () => 5,
  probeImage: async () => ({ w: 1024, h: 1024 }),
  probeAudioSeconds: async () => 5,
  featurePricing: async () => ({ prices: {} }),
  quote: async () => ({ coins: 25 }),
  uploadFile: vi.fn(async () => "https://cdn.test/upload.png"),
  a2e: vi.fn(async (path: string, init?: any) => {
    if (init?.method === "POST") {
      posted.push(path);
      seq++;
      return { code: 0, data: { _id: `task${seq}`, current_status: "processing" } };
    }
    return { code: 0, data: { _id: "task", current_status: "completed", result_image_url: `https://cdn.test/img-${seq}.png`, coins: 25 } };
  }),
  A2EError: class extends Error { status = 0; },
  TaskFailed: class extends Error {},
  guessType: () => "image",
  looksLikeMedia: () => true,
  sleep: async () => undefined,
  setAuth: vi.fn(),
  auth: { apiKey: "sk", baseUrl: "https://api.test" },
}));

// Stubbed AFTER the store is imported (static imports above already ran): the
// store's module init registers window listeners when a window exists.
const at = (path: string) => vi.stubGlobal("window", { location: { pathname: path } });

beforeEach(() => {
  posted.length = 0;
  seq = 0;
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const chain = () => TEMPLATES.find((t) => t.id === "a2e-chain")!;

describe("the A2E chain template (the owner's workflow)", () => {
  it("is the workflow: scene → A2E Image v3, motion + frame → A2E Video v2, clip → AI Upscale V2", () => {
    const wf = chain().build();
    expect(wf.nodes.filter((n) => n.type === "prompt")).toHaveLength(2);
    const models = wf.nodes.filter((n) => n.type === "model");
    expect(models.map((m) => (m.data as any).modelId)).toEqual(["a2e-image", "a2e-video", "upscale"]);
    const byId = Object.fromEntries(models.map((m) => [(m.data as any).modelId, (m.data as any).params]));
    // The settings on the screenshot, exactly.
    expect(byId["a2e-image"]).toMatchObject({ model_type: "a2e-v3", aspect_ratio: "16:9", resolution: "1080P", max_images: 1 });
    expect(byId["a2e-video"]).toMatchObject({ model_version: "a2e-v2", gmode: "image-to-video", video_time: 8, number_of_images: 1, auto_add_audio: true, extend_prompt: true });
    expect(byId["upscale"]).toMatchObject({ model_version: "v2", mediakit_resolution: "4k" });
  });

  it("wires the chain exactly: prompt → image → video (+ motion) → upscale", () => {
    const wf = chain().build();
    const kindOf = Object.fromEntries(wf.nodes.map((n) => [n.id, n.type === "model" ? (n.data as any).modelId : n.type]));
    const wires = wf.edges.map((e) => `${kindOf[e.source]}→${kindOf[e.target]}.${e.targetHandle}`).sort();
    expect(wires).toEqual(
      [
        "a2e-image→a2e-video.image",
        "a2e-video→upscale.source",
        "prompt→a2e-image.prompt",
        "prompt→a2e-video.prompt",
      ].sort(),
    );
  });

  it("feeds the video request the wired motion prompt", async () => {
    const wf = chain().build();
    useStore.getState().load(wf as any, { force: true });
    const vid = useStore.getState().nodes.find((n) => n.data.modelId === "a2e-video")!;
    const { body } = await buildRequest(vid.id, true);
    expect(String(body.prompt)).toContain("ultra-slow push-in");
    expect(body.negative_prompt).toBeUndefined();
    expect(body.model_version).toBe("a2e-v2");
    expect(body.video_time).toBe(8);
  });
});

describe("the A2E chain demo setup — actual A2E model outputs", () => {
  it("marks each stage's output as an actual A2E model output, from the uploaded files", () => {
    const p = DEMO_PRESETS.find((x) => x.id === "a2e-chain-actual")!;
    expect(p.outputs!["a2e-image"]).toEqual([
      { type: "image", url: "https://a2eflow-jdsdev.vercel.app/showcase/a2e-image-v3-output.jpg", label: "Actual A2E model output" },
    ]);
    expect(p.outputs!["a2e-video"]).toEqual([
      { type: "video", url: "https://a2eflow-jdsdev.vercel.app/showcase/a2e-video-v2-output.mp4", label: "Actual A2E model output" },
    ]);
    expect(p.outputs!["upscale"]).toEqual([
      { type: "video", url: "https://a2eflow-jdsdev.vercel.app/showcase/ai-upscale-v2-output.mp4", label: "Actual A2E model output" },
    ]);
  });

  it("locks the preset in place like every demo setup", () => {
    const wf = DEMO_PRESETS.find((x) => x.id === "a2e-chain-actual")!.build();
    expect(wf.nodes.length).toBeGreaterThan(0);
    expect(wf.nodes.every((n) => (n.data as any).demoLocked)).toBe(true);
  });

  it("lands the actual outputs on a demo run, says so in the log — and samples return once unloaded", async () => {
    const p = DEMO_PRESETS.find((x) => x.id === "a2e-chain-actual")!;
    useStore.getState().set({ apiKeySet: true, runtime: {} } as any);
    useStore.getState().load(p.build() as any, { force: true });
    const { setActualOutputs, setSimSpeed } = await import("../src/lib/demoRun");
    setActualOutputs(p.outputs!);
    at("/demo");
    setSimSpeed(0);
    const { runAll } = await import("../src/lib/engine");
    await runAll();

    const st = useStore.getState();
    const idOf = (modelId: string) => st.nodes.find((n) => n.data.modelId === modelId)!.id;
    expect(st.runtime[idOf("a2e-image")]?.results?.[0]).toMatchObject({
      type: "image",
      url: "https://a2eflow-jdsdev.vercel.app/showcase/a2e-image-v3-output.jpg",
      label: "Actual A2E model output",
    });
    expect(st.runtime[idOf("a2e-video")]?.results?.[0]).toMatchObject({
      type: "video",
      url: "https://a2eflow-jdsdev.vercel.app/showcase/a2e-video-v2-output.mp4",
      label: "Actual A2E model output",
    });
    expect(st.runtime[idOf("upscale")]?.results?.[0]).toMatchObject({
      type: "video",
      url: "https://a2eflow-jdsdev.vercel.app/showcase/ai-upscale-v2-output.mp4",
      label: "Actual A2E model output",
    });
    expect(st.log.some((l) => l.msg.includes("actual A2E model output"))).toBe(true);
    expect(posted.length).toBe(0);

    // Unloading the setup restores the clearly-sample demo media everywhere.
    setActualOutputs(null);
    useStore.getState().set({ runtime: {} } as any);
    await runAll();
    expect(useStore.getState().runtime[idOf("a2e-image")]?.results?.[0]?.url).toBe("/showcase/sample-1.jpg");
    setSimSpeed(1);
  });
});
