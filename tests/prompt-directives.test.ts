import { describe, expect, it, beforeEach } from "vitest";
import { applyDirectives, readDirectives } from "../src/lib/directives";

/**
 * Settings stated inside a prompt.
 *
 * A pasted reference block carries its own direction — "…photorealistic, 9:16 vertical, 3 seconds." —
 * and setting that by hand on every node is the busywork the parser exists to remove.
 *
 * The risk is the opposite failure: a prompt quietly overwriting a control the user set deliberately,
 * or a number being invented because a model happened to have a similarly named field. Both are
 * tested here, and both are refusals.
 */

const EXAMPLE = "[SCENE CHAR1 using its weight to pin the struggling CHAR2 into the riverbed silt, CHAR2 tail whipping and splashing water, medium shot, handheld camera shake, cinematic lighting, photorealistic, 9:16 vertical, 3 seconds.]";

describe("reading", () => {
  it("finds the ratio and the duration in the example prompt", () => {
    expect(readDirectives(EXAMPLE)).toEqual([
      { kind: "duration", value: 3, phrase: "3 seconds" },
      { kind: "aspect", value: "9:16", phrase: "9:16" },
    ]);
  });

  it("only reads explicit numeric aspect ratios, not framing words", () => {
    expect(readDirectives("a fox in snow, portrait")).toEqual([]);
    expect(readDirectives("a wide landscape shot")).toEqual([]);
    expect(readDirectives("a widescreen frame")).toEqual([]);
    expect(readDirectives("a square frame")).toEqual([]);
    expect(
      readDirectives(
        "Small red fox looking around in natural forest, handheld gentle camera, slow horizontal pan left and right as it scans, smooth natural motion, 24fps, realistic fur texture, soft diffused daylight"
      )
    ).toEqual([]);
    expect(readDirectives("a fox in snow, vertical camera tilt")).toEqual([]);
    expect(readDirectives("portrait 4:3 shot")).toEqual([{ kind: "aspect", value: "4:3", phrase: "4:3" }]);
    expect(readDirectives("square 1:1 and 3:4")).toEqual([
      { kind: "aspect", value: "1:1", phrase: "1:1" },
      { kind: "aspect", value: "3:4", phrase: "3:4" },
    ]);
  });

  it("does not mistake a time for a ratio", () => {
    expect(readDirectives("a 16:9 frame, vertical camera move")).toEqual([{ kind: "aspect", value: "16:9", phrase: "16:9" }]);
  });

  it("does not read a bare number as a duration", () => {
    expect(readDirectives("three characters stand in the silt for 3 beats")).toEqual([]);
    expect(readDirectives("3:1 ultra-wide, no timing stated")).toEqual([{ kind: "aspect", value: "3:1", phrase: "3:1" }]);
  });

  it("reads seconds written several ways", () => {
    expect(readDirectives("a fox, 10s")[0]).toMatchObject({ kind: "duration", value: 10 });
    expect(readDirectives("duration: 5")[0]).toMatchObject({ kind: "duration", value: 5 });
    expect(readDirectives("a fox, 7 sec")[0]).toMatchObject({ kind: "duration", value: 7 });
  });

  it("finds nothing in an ordinary prompt", () => {
    expect(readDirectives("a fox curled asleep in fresh snow, soft overcast light")).toEqual([]);
  });
});

const field = (key: string, extra: Record<string, unknown> = {}) => ({ key, ...extra });

describe("applying", () => {
  it("sets a ratio the model offers", () => {
    const r = applyDirectives({
      prompt: EXAMPLE,
      params: { aspect_ratio: "1:1", resolution: "1080P" },
      defaults: { aspect_ratio: "1:1", resolution: "1080P" },
      fields: [field("aspect_ratio", { options: ["1:1", "9:16", "16:9"].map((v) => ({ value: v })) })],
    });
    expect(r.params.aspect_ratio).toBe("9:16");
    expect(r.applied).toEqual([{ field: "aspect_ratio", value: "9:16", phrase: "9:16" }]);
    // The duration has nowhere to go on an image node, and says so rather than vanishing.
    expect(r.ignored).toEqual([{ kind: "duration", value: "3s", phrase: "3 seconds", reason: "this model has no duration control" }]);
  });

  it("sets a duration the model offers", () => {
    const r = applyDirectives({
      prompt: "the hunt, 3 seconds",
      params: { video_time: "5" },
      defaults: { video_time: "5" },
      fields: [field("video_time", { min: 3, max: 20 })],
    });
    expect(r.params.video_time).toBe("3");
  });

  it("writes the control that is on screen, not a hidden sibling with an earlier name", () => {
    // A2E Video has `video_time` (image modes) and `video_time_sel` (text-to-video) declared in that
    // order. Matching by name alone wrote the hidden slider, and the request — which reads
    // `video_time_sel` in that mode — went out unchanged: a setting that looked applied and was not.
    const withSel = applyDirectives({
      prompt: "the hunt, 10 seconds",
      params: { video_time: "5", video_time_sel: "5" },
      defaults: { video_time: "5", video_time_sel: "5" },
      fields: [
        field("video_time", { min: 3, max: 20, show: () => false }),
        field("video_time_sel", { options: ["5", "10", "15"].map((v) => ({ value: v })), show: () => true }),
      ],
    });
    expect(withSel.applied[0].field).toBe("video_time_sel");
    expect(withSel.params.video_time_sel).toBe("10");
    expect(withSel.params.video_time).toBe("5");
  });

  it("never overwrites a value the user set by hand", () => {
    const r = applyDirectives({
      prompt: EXAMPLE,
      params: { aspect_ratio: "16:9" },     // chosen deliberately; the model default is 1:1
      defaults: { aspect_ratio: "1:1" },
      fields: [field("aspect_ratio", { options: ["1:1", "9:16", "16:9"].map((v) => ({ value: v })) })],
    });
    expect(r.params.aspect_ratio).toBe("16:9");
    expect(r.applied).toEqual([]);
  });

  it("refuses a ratio the model does not offer, instead of inventing one", () => {
    const r = applyDirectives({
      prompt: "a fox, 21:9",
      params: { aspect_ratio: "1:1" },
      defaults: { aspect_ratio: "1:1" },
      fields: [field("aspect_ratio", { options: ["1:1", "9:16", "16:9"].map((v) => ({ value: v })) })],
    });
    expect(r.params.aspect_ratio).toBe("1:1");
    expect(r.ignored[0]).toMatchObject({ value: "21:9" });
    expect(r.ignored[0].reason).toContain("offers");
  });

  it("refuses a duration outside a slider's range", () => {
    const r = applyDirectives({
      prompt: "the hunt, 40 seconds",
      params: { video_time: "5" },
      defaults: { video_time: "5" },
      fields: [field("video_time", { min: 3, max: 20 })],
    });
    expect(r.params.video_time).toBe("5");
    expect(r.ignored[0].reason).toContain("3–20 s");
  });

  it("refuses a duration the model's own list does not contain", () => {
    const r = applyDirectives({
      prompt: "the hunt, 7 seconds",
      params: { video_time_sel: "5" },
      defaults: { video_time_sel: "5" },
      fields: [field("video_time_sel", { options: ["5", "10", "15"].map((v) => ({ value: v })) })],
    });
    expect(r.params.video_time_sel).toBe("5");
    expect(r.ignored[0].reason).toContain("offers 5, 10, 15");
  });

  it("leaves params untouched when the prompt says nothing", () => {
    const params = { aspect_ratio: "9:16", resolution: "2K" };
    const r = applyDirectives({ prompt: "a fox in snow", params, defaults: { aspect_ratio: "1:1", resolution: "1080P" }, fields: [] });
    expect(r.params).toEqual(params);
    expect(r.applied).toEqual([]);
  });

  it("respects a pinned default value when the user chose it by hand", () => {
    const r = applyDirectives({
      prompt: "portrait 9:16",
      params: { aspect_ratio: "1:1" },
      defaults: { aspect_ratio: "1:1" },
      pinned: ["aspect_ratio"],
      fields: [{ key: "aspect_ratio", options: [{ value: "1:1" }, { value: "9:16" }] }],
    });
    expect(r.params.aspect_ratio).toBe("1:1");
    expect(r.applied).toEqual([]);
    expect(r.ignored).toEqual([]);
  });

  it("refuses a duration or aspect control that is hidden in the current mode", () => {
    const r = applyDirectives({
      prompt: "9:16, 4 seconds",
      params: { mode: "i2v", aspect_ratio: "16:9", duration: 5 },
      defaults: { mode: "i2v", aspect_ratio: "16:9", duration: 5 },
      fields: [
        { key: "aspect_ratio", options: [{ value: "16:9" }, { value: "9:16" }], show: (p) => p.mode !== "i2v" },
        { key: "duration", min: 3, max: 10, def: 5, show: (p) => p.mode !== "i2v" },
      ],
    });
    expect(r.applied).toEqual([]);
    expect(r.ignored).toEqual([
      { kind: "duration", value: "4s", phrase: "4 seconds", reason: "this model has no duration control in this mode" },
      { kind: "aspect", value: "9:16", phrase: "9:16", reason: "this model has no aspect-ratio control in this mode" },
    ]);
  });

  it("stores a numeric slider duration as a number when field.def is numeric", () => {
    const r = applyDirectives({
      prompt: "6 seconds clip",
      params: { video_time: 5 },
      defaults: { video_time: 5 },
      fields: [{ key: "video_time", min: 3, max: 20, def: 5 }],
    });
    expect(r.params.video_time).toBe(6);
    expect(typeof r.params.video_time).toBe("number");
  });
});

describe("through the build", () => {
  beforeEach(async () => {
    const { useStore } = await import("../src/lib/store");
    useStore.getState().set({ runtime: {} });
  });

  const setup = async (modelId: string, params: Record<string, unknown> = {}) => {
    const { useStore } = await import("../src/lib/store");
    useStore.getState().load({
      name: "t",
      nodes: [
        { id: "p", type: "parser", position: { x: 0, y: 0 }, data: { text: EXAMPLE, parse: { mode: "separator", separator: "[", bracketBlocks: true } } },
        { id: "m", type: "model", position: { x: 400, y: 0 }, data: { modelId, params, manual: {} } },
      ],
      edges: [{ id: "e", source: "p", sourceHandle: "out-0", target: "m", targetHandle: "prompt" }],
    } as any, { force: true });
    const { buildRequest } = await import("../src/lib/build");
    return buildRequest("m", true);
  };

  it("carries 9:16 into an image node's request", async () => {
    const { body, error } = await setup("a2e-image", { model_type: "a2e-v3" });
    expect(error).toBeUndefined();
    expect(body.aspect_ratio).toBe("9:16");
  });

  it("leaves the phrase in the prompt that is sent", async () => {
    const { body } = await setup("a2e-image", { model_type: "a2e-v3" });
    // The parser reads the prompt; it does not edit it.
    expect(String(body.prompt)).toContain("9:16 vertical");
    expect(String(body.prompt)).toContain("3 seconds");
  });

  it("says on the build what it applied and what it could not", async () => {
    const { note } = await setup("a2e-image", { model_type: "a2e-v3" });
    expect(note).toContain("aspect_ratio 9:16");
    expect(note).toContain("3s not applied");
  });

  it("does not override an aspect ratio the node was set to", async () => {
    const { body } = await setup("a2e-image", { model_type: "a2e-v3", aspect_ratio: "16:9" });
    expect(body.aspect_ratio).toBe("16:9");
  });

  it("sets the duration on a video node that has one, in the control its mode reads", async () => {
    // Text-to-video reads `video_time_sel`, whose own list is 5 / 10 / 15 — so 3 s is refused there,
    // with the list named. Image-to-video reads the 3–20 s slider, and there 3 s applies.
    const text = await setup("a2e-video", { gmode: "text-to-video" });
    expect(String(text.body.video_time)).toBe("5");
    expect(text.note).toContain("offers 5, 10, 15");

    const image = await setup("a2e-video", { gmode: "image-to-video" });
    expect(String(image.body.video_time)).toBe("3");
    expect(image.note).toContain("video_time 3s");
  });

  it("records manually edited default params as pinned so prompts cannot override them", async () => {
    const { useStore } = await import("../src/lib/store");
    const { buildRequest } = await import("../src/lib/build");
    await setup("a2e-image", { model_type: "a2e-v3" });
    useStore.getState().updateParams("m", { aspect_ratio: "1:1" });
    const pinned = useStore.getState().nodes.find((n) => n.id === "m")?.data.pinned;
    expect(pinned).toContain("aspect_ratio");
    const { body } = await buildRequest("m", true);
    expect(body.aspect_ratio).toBe("1:1");
  });
});
