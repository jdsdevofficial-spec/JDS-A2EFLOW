import { describe, expect, it, beforeEach } from "vitest";
import { MODELS, getDef } from "../src/lib/registry";
import { buildRequest } from "../src/lib/engine";
import { GROUP_ORDER } from "../src/lib/order";
import { fresh, model, useStore, withPrompt } from "./helpers";

/**
 * Alibaba HappyWan on the `happy-wan` alias (POST /v1/happyWanVideo/start).
 *
 * The request shape is unlike the flat families: an `input` (prompt + ordered `media`
 * typed first_frame / last_frame / reference_image / reference_video / reference_audio)
 * and `parameters` (reference_task_type, resolution, ratio, duration, audio). Frames and
 * references are mutually exclusive at the provider, edits carry neither ratio choice nor
 * duration, while price calculation is delegated to Cheap.dev’s live USD catalog.
 */

beforeEach(fresh);

const manual = (id: string, m: Record<string, string>) => useStore.getState().updateData(id, { manual: m });

describe("HappyWan is registered as its own family", () => {
  it("carries its compatible API endpoint and prompt limit", () => {
    const def = getDef("happy-wan")!;
    expect(def).toBeTruthy();
    expect(def.group).toBe("HappyWan");
    expect(def.endpoint).toBe("/v1/happyWanVideo/start");
    expect(def.detail!("x")).toBe("/v1/happyWanVideo/x");
    expect(def.textLimits).toEqual([{ key: "prompt", max: 20000, source: "HappyWan" }]);
    expect(MODELS.some((m) => m.id === "happy-wan")).toBe(true);
    expect(GROUP_ORDER).toContain("HappyWan");
  });
});

describe("HappyWan request bodies", () => {
  it("text-to-video sends the nested input/parameters shape with task type auto", async () => {
    const n = withPrompt(model("happy-wan"));
    const { body, error } = await buildRequest(n.id, true);
    expect(error).toBeUndefined();
    expect(body).toMatchObject({
      model: "happy-wan",
      input: { prompt: expect.stringContaining("cinematic") },
      parameters: { reference_task_type: "auto", resolution: "1080P", ratio: "adaptive", duration: 5, audio: true },
    });
    expect(body.input.media ?? []).toHaveLength(0);
    expect(body.parameters.duration).toBe(5);
  });

  it("image-to-video takes a first frame, a last frame, or both — and refuses neither", async () => {
    const n = withPrompt(model("happy-wan", { mode: "image-to-video" }));
    let r = await buildRequest(n.id, true);
    expect(r.error).toMatch(/frame/i);

    manual(n.id, { firstFrame: "https://cdn.test/f.png" });
    r = await buildRequest(n.id, true);
    expect(r.error).toBeUndefined();
    expect(r.body.input.media).toEqual([{ type: "first_frame", url: "https://cdn.test/f.png" }]);
    expect(r.body.parameters.reference_task_type).toBe("auto");

    manual(n.id, { firstFrame: "https://cdn.test/f.png", lastFrame: "https://cdn.test/l.png" });
    r = await buildRequest(n.id, true);
    expect(r.body.input.media).toEqual([
      { type: "first_frame", url: "https://cdn.test/f.png" },
      { type: "last_frame", url: "https://cdn.test/l.png" },
    ]);
  });

  it("reference mode orders media images → videos → audio and asks for the reference task", async () => {
    const n = withPrompt(model("happy-wan", { mode: "reference-to-video" }));
    manual(n.id, {
      refImages: "https://cdn.test/i1.png https://cdn.test/i2.png",
      refVideos: "https://cdn.test/v1.mp4",
      refAudios: "https://cdn.test/a1.mp3",
    });
    const { body, error } = await buildRequest(n.id, true);
    expect(error).toBeUndefined();
    expect(body.parameters.reference_task_type).toBe("reference");
    expect(body.input.media).toEqual([
      { type: "reference_image", url: "https://cdn.test/i1.png" },
      { type: "reference_image", url: "https://cdn.test/i2.png" },
      { type: "reference_video", url: "https://cdn.test/v1.mp4" },
      { type: "reference_audio", url: "https://cdn.test/a1.mp3" },
    ]);

    // An empty reference run is refused in plain words, not by the provider.
    useStore.getState().updateData(n.id, { manual: {} });
    expect((await buildRequest(n.id, true)).error).toMatch(/reference/i);
  });

  it("edits are adaptive with no duration; extends keep the duration slider", async () => {
    const edit = withPrompt(model("happy-wan", { mode: "video-edit", ratio: "21:9", duration: 20 }));
    manual(edit.id, { editVideo: "https://cdn.test/src.mp4" });
    let r = await buildRequest(edit.id, true);
    expect(r.error).toBeUndefined();
    expect(r.body.parameters).toMatchObject({ reference_task_type: "edit", ratio: "adaptive" });
    expect(r.body.parameters.duration).toBeUndefined();
    expect(r.body.input.media).toEqual([{ type: "reference_video", url: "https://cdn.test/src.mp4" }]);

    const ext = withPrompt(model("happy-wan", { mode: "video-extend", ratio: "9:16", duration: 12 }));
    manual(ext.id, { editVideo: "https://cdn.test/src.mp4" });
    r = await buildRequest(ext.id, true);
    expect(r.body.parameters).toMatchObject({ reference_task_type: "extend", ratio: "9:16", duration: 12 });

    useStore.getState().updateData(ext.id, { manual: {} });
    // Non-preview: a preview placeholder-fills min-1 ports so quotes can build; the real
    // run build is where a missing source must be refused, in the port's own words.
    expect((await buildRequest(ext.id, false)).error).toMatch(/needs at least 1/);
  });
});
