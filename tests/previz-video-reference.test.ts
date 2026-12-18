import { describe, expect, it } from "vitest";
import { buildRequest } from "../src/lib/build";
import { useStore, type Workflow } from "../src/lib/store";

/**
 * Empty canvas with NO API key — the WebM item must keep its local data URL
 * (the hosted-upload path stays disabled, so nothing touches the network).
 */
function resetLocal() {
  useStore.getState().load({ nodes: [], edges: [], name: "test" } as Workflow, { force: true });
  useStore.getState().set({ apiKeySet: false, modal: null, log: [] });
}

describe("previz WebM → video reference node", () => {
  it("creates a video media node carrying the WebM on an empty canvas", () => {
    resetLocal();
    const webm = "data:video/webm;base64,GkXfoA==";
    const id = useStore.getState().createPrevizVideoReference(webm, "Cam 1 Wide");

    const node = useStore.getState().nodes.find((n) => n.id === id);
    expect(node).toBeTruthy();
    expect(node!.type).toBe("media");
    expect(node!.data.media).toBe("video");
    expect(node!.data.title).toBe("Video Reference · Cam 1 Wide");
    expect(node!.position).toEqual({ x: 80, y: 120 });

    const items = node!.data.items as { url: string; name: string; preview: string }[];
    expect(items).toHaveLength(1);
    expect(items[0].url).toBe(webm);
    expect(items[0].preview).toBe(webm);
    expect(items[0].name).toBe("cam-1-wide-previz.webm");

    // A reference is a standalone asset — no edges are invented for it.
    expect(useStore.getState().edges).toHaveLength(0);
  });

  it("lands to the right of an existing A→B workflow without disturbing it", () => {
    resetLocal();
    const jpg = "data:image/jpeg;base64,/9j/4AAQ";
    const abId = useStore.getState().createPrevizABWorkflow(jpg, jpg, "Cam 1 Wide", "push in");
    const refId = useStore.getState().createPrevizVideoReference("data:video/webm;base64,GkXf", "Cam 1 Wide");

    const nodes = useStore.getState().nodes;
    const ab = nodes.find((n) => n.id === abId)!;
    const ref = nodes.find((n) => n.id === refId)!;
    expect(ref.position.x).toBeGreaterThan(ab.position.x);
    expect(ref.position.x).toBeGreaterThanOrEqual(ab.position.x + 440);

    // The A→B wiring is untouched: two image frames, prompt, model node, frame bg.
    expect(nodes.filter((n) => n.data.media === "image").length).toBeGreaterThanOrEqual(2);
    expect(nodes.filter((n) => n.data.media === "video")).toHaveLength(1);
    expect(useStore.getState().edges).toHaveLength(3);
  });
});

describe("reference package → A2E Reference-mode workflow", () => {
  it("wires character refs, move WebM and shot prompt into one request", async () => {
    resetLocal();
    // Hosted URLs — data: URLs are local-only and resolveInputs drops them from the wire
    // (the canvas upgrades fresh captures via upload; these stand in for that post-upload state).
    const jpg = "https://cdn.example/maria-ref.jpg";
    const webm = "https://cdn.example/cam-1-wide-move.webm";
    const id = useStore.getState().createPrevizReferencePackage({
      label: "Cam 1 Wide",
      prompt: "Wide establishing. Maria stands left of frame.",
      webmUrl: webm,
      refs: [{ url: jpg, name: "maria-ref.png" }],
    });

    const nodes = useStore.getState().nodes;
    const video = nodes.find((n) => n.id === id)!;
    expect(video.data.modelId).toBe("a2e-video");
    expect(video.data.params.gmode).toBe("reference-to-video");

    const toVideo = useStore.getState().edges.filter((e) => e.target === id);
    expect(toVideo.filter((e) => e.targetHandle === "refImages")).toHaveLength(1);
    expect(toVideo.filter((e) => e.targetHandle === "refVideos")).toHaveLength(1);
    expect(toVideo.filter((e) => e.targetHandle === "prompt")).toHaveLength(1);

    const promptId = toVideo.find((e) => e.targetHandle === "prompt")!.source;
    expect(nodes.find((n) => n.id === promptId)!.data.text).toContain("Maria stands left");

    // The wire body: reference mode carries generation_params.reference_assets (the photo +
    // the move video) and NO start frame — frames and reference assets are mode-exclusive
    // (A2E documents generation_params as text/reference-only, omitted for image-to-video).
    const { body, error } = await buildRequest(id, true);
    expect(error).toBeUndefined();
    expect(body.generation_mode).toBe("reference-to-video");
    expect(body.image_url).toBeUndefined();
    expect(body.model_type).toBeUndefined();

    const assets = body.generation_params.reference_assets as { type: string; url: string; duration_seconds?: number }[];
    expect(assets).toHaveLength(2);
    expect(assets.find((a) => a.type === "image")?.url).toBe(jpg);
    const vidAsset = assets.find((a) => a.type === "video");
    expect(vidAsset?.url).toBe(webm);
    // duration_seconds is audio-only — the server measures video clips itself.
    expect(body.prompt).toContain("Maria stands left");

    // Ref Package pre-fills A2E's negative prompt (published 0/200 field, wired in this PR).
    expect(body.negative_prompt).toBe("blurry, distorted, identity drift, extra limbs");

    // An empty value is omitted entirely; a custom one rides along verbatim.
    const params = { ...(video.data.params as Record<string, unknown>) };
    useStore.setState((s) => ({ nodes: s.nodes.map((n) => (n.id === id ? { ...n, data: { ...n.data, params: { ...params, negative_prompt: "" } } } : n)) }));
    const { body: without } = await buildRequest(id, true);
    expect(without.negative_prompt).toBeUndefined();

    useStore.setState((s) => ({ nodes: s.nodes.map((n) => (n.id === id ? { ...n, data: { ...n.data, params: { ...params, negative_prompt: " watermark, text" } } } : n)) }));
    const { body: custom } = await buildRequest(id, true);
    expect(custom.negative_prompt).toBe("watermark, text"); // trimmed
  });
});
