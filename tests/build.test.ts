import { describe, expect, it, beforeEach } from "vitest";
import { MODELS, getDef } from "../src/lib/registry";
import { buildRequest } from "../src/lib/engine";
import { fresh, makeNode, model, useStore, withPrompt } from "./helpers";

/**
 * Every model must produce a request body A2E will accept from a freshly created node.
 * This is the suite that makes the engine refactor safe: it pins the observable contract
 * (which keys exist, what types they hold) without knowing how the code is organised.
 */

beforeEach(fresh);

/** Keys that must always be present and always be a usable value. */
const CORE = ["duration", "duration_s", "video_time", "video_time_sel", "duration_sel"];

describe("every model builds a clean body", () => {
  for (const def of MODELS.filter((m) => m.kind === "video" || m.kind === "image")) {
    it(`${def.id}`, async () => {
      // Images take a prompt too (a text→image needs text); the helper wires one in.
      const n = withPrompt(model(def.id));
      const { body, error } = await buildRequest(n.id, true);

      // Image nodes need no prompt; video nodes do, and the helper supplies one.
      expect(error, `${def.id} build error: ${error}`).toBeUndefined();
      expect(body, def.id).toBeTruthy();

      const json = JSON.stringify(body);
      expect(json, def.id).not.toContain("undefined");
      expect(json, def.id).not.toContain("NaN");
      expect(json, def.id).not.toContain("null,");

      for (const k of CORE) {
        if (body[k] === undefined) continue;
        // Durations are sent as A2E expects: a number, or a numeric string.
        expect(Number(body[k]), `${def.id}.${k}=${JSON.stringify(body[k])}`).toBeGreaterThan(0);
      }
      if (body.duration !== undefined && def.kind === "video") {
        expect(Number(body.duration), `${def.id} duration`).toBeGreaterThan(0);
      }
    });
  }
});

describe("duration is always a length the model sells", () => {
  it("the body's duration is one of the model's own options", async () => {
    const { durationsFor } = await import("../src/lib/videoDurations");
    for (const def of MODELS.filter((m) => m.kind === "video")) {
      const n = withPrompt(model(def.id));
      const { body } = await buildRequest(n.id, true);
      const d = Number(body?.duration ?? body?.video_time ?? 0);
      if (!d) continue;
      const offered = durationsFor(def.id, 120);
      if (!offered.length) continue;
      expect(offered, `${def.id} sent ${d}s, offers ${offered.join("/")}`).toContain(d);
    }
  });
});

describe("validation speaks plainly", () => {
  it("a missing prompt says so instead of failing later", async () => {
    const n = model("kling-4.0");
    const { error } = await buildRequest(n.id, true);
    expect(error).toMatch(/prompt/i);
  });

  it("a deleted node reports a plain error rather than an exception", async () => {
    const n = withPrompt(model("kling-4.0"));
    useStore.getState().deleteNode(n.id);
    await expect(buildRequest(n.id, true)).rejects.toThrow(/unknown/i);
  });
});

/**
 * A2E's OpenAPI schema types `video_time` as an integer. We sent "5" (a string, because every
 * control stores text) and the API answered with a bare "Validation Failed" — the exact
 * failure a user hit on /v1/userImage2Video/start.
 */
describe("A2E Video sends what the schema declares", () => {
  const cases: [string, Record<string, any>, Record<string, string>][] = [
    ["image-to-video", {}, { image: "https://cdn.test/a.png" }],
    ["text-to-video", {}, {}],
    ["reference-to-video", {}, { refImages: "https://cdn.test/r.png" }],
    ["first-last-frame", {}, { image: "https://cdn.test/a.png", endImage: "https://cdn.test/b.png" }],
    ["extend-video", {}, { startVideo: "https://cdn.test/v.mp4" }],
  ];

  for (const [gmode, extra, manual] of cases) {
    it(`${gmode}: video_time is an integer`, async () => {
      const n = withPrompt(model("a2e-video", { gmode, ...extra }));
      useStore.getState().updateData(n.id, { manual });
      const { body, error } = await buildRequest(n.id, true);
      expect(error).toBeUndefined();
      expect(typeof body.video_time, `got ${JSON.stringify(body.video_time)}`).toBe("number");
      expect(Number.isInteger(body.video_time)).toBe(true);
    });
  }

  // The schema says image_url is "Required for image-to-video; omit for text-to-video and
  // reference-to-video" — sending it there is a 400 waiting to happen.
  it("omits image_url in the modes that do not take one", async () => {
    for (const gmode of ["text-to-video", "reference-to-video"]) {
      const n = withPrompt(model("a2e-video", { gmode }));
      if (gmode === "reference-to-video") useStore.getState().updateData(n.id, { manual: { refImages: "https://cdn.test/r.png" } });
      const { body } = await buildRequest(n.id, true);
      expect(body.image_url, gmode).toBeUndefined();
      expect("image_url" in body, `${gmode} should not carry the key at all`).toBe(false);
    }
  });

  // Reference mode only accepts 3/4/5/10/15 s and text only 5/10/15. The selects cannot
  // produce anything else, so this guards stored workflows and imported JSON instead.
  it("rejects a duration the mode does not sell, by name", () => {
    const def = getDef("a2e-video")!;
    const inputs = { prompt: ["x"], image: [], endImage: [], startVideo: [], refImages: ["u"], refVideos: [], refAudios: [] } as any;
    expect(def.validate!({ gmode: "text-to-video", video_time_sel: "7" } as any, inputs)).toMatch(/5, 10 or 15/);
    expect(def.validate!({ gmode: "reference-to-video", video_time_sel: "7" } as any, inputs)).toMatch(/3, 4, 5, 10 or 15/);
    expect(def.validate!({ gmode: "text-to-video", video_time_sel: "10" } as any, inputs)).toBeUndefined();
  });
});

describe("Grok Imagine Video sends its string-enum duration", () => {
  it("keeps duration as the API's accepted string value while retaining the selected mode/version", async () => {
    const n = withPrompt(model("grok-video", {
      model_version: "legacy",
      model_type: "text-to-video",
      mode: "normal",
      duration: "6",
      aspect_ratio: "16:9",
      resolution: "480p",
    }));
    const { body, error } = await buildRequest(n.id, true);
    expect(error).toBeUndefined();
    expect(body).toMatchObject({
      model_version: "legacy",
      model_type: "text-to-video",
      mode: "normal",
      duration: "6",
      aspect_ratio: "16:9",
      resolution: "480p",
    });
    expect(typeof body.duration).toBe("string");
  });

  it("coerces grok-video auto aspect_ratio to 16:9 in text-to-video", async () => {
    const n = withPrompt(model("grok-video", {
      model_version: "legacy",
      model_type: "text-to-video",
      aspect_ratio: "auto",
    }));
    const { body, error } = await buildRequest(n.id, true);
    expect(error).toBeUndefined();
    expect(body.aspect_ratio).toBe("16:9");
  });

  it("repairs a2e-video v1 text-to-video to image-to-video and still rejects it in direct validate()", async () => {
    const def = getDef("a2e-video")!;
    const n = withPrompt(model("a2e-video", {
      model_version: "a2e",
      gmode: "text-to-video",
      video_time_sel: "5",
    }));
    const { body, error } = await buildRequest(n.id, true);
    expect(error).toBeUndefined();
    expect(body.generation_mode).toBe("image-to-video");
    expect(def.validate!({ model_version: "a2e", gmode: "text-to-video", video_time_sel: "5" } as any, { prompt: ["p"], image: [], endImage: [], startVideo: [], refImages: [], refVideos: [], refAudios: [] }))
      .toMatch(/A2E v1 does not support Text → Video/);
  });

  it("forces auto_add_audio off on a2e-video v1 while preserving it on v2", async () => {
    const { useStore } = await import("../src/lib/store");
    const v1 = model("a2e-video", { model_version: "a2e", gmode: "image-to-video", video_time: 5, auto_add_audio: true });
    useStore.getState().updateData(v1.id, { manual: { image: "https://example.test/start.png" } });
    const builtV1 = await buildRequest(v1.id, true);
    expect(builtV1.error).toBeUndefined();
    expect(builtV1.body.auto_add_audio).toBe(false);

    const v2 = model("a2e-video", { model_version: "a2e-v2", gmode: "image-to-video", video_time: 5, auto_add_audio: true });
    useStore.getState().updateData(v2.id, { manual: { image: "https://example.test/start.png" } });
    const builtV2 = await buildRequest(v2.id, true);
    expect(builtV2.error).toBeUndefined();
    expect(builtV2.body.auto_add_audio).toBe(true);
  });

  it("hides Text → Video on a2e-video v1, coerces switching from v2 text mode, validates endImage, sends skip_face_enhance, and updates dynamic hints", async () => {
    const { useStore } = await import("../src/lib/store");
    const { rv } = await import("../src/lib/registry/helpers");
    const def = getDef("a2e-video")!;
    const gmodeField = def.fields.find((f) => f.key === "gmode")!;
    const audioField = def.fields.find((f) => f.key === "auto_add_audio")!;
    const imagePort = def.ports.find((p) => p.id === "image")!;

    expect(rv(gmodeField.options, { model_version: "a2e" })!.map((x) => x.value)).not.toContain("text-to-video");
    expect(rv(gmodeField.options, { model_version: "a2e-v2" })!.map((x) => x.value)).toContain("text-to-video");
    expect(rv(audioField.hint, { model_version: "a2e" })).toBe("Off on v1");
    expect(rv(audioField.hint, { model_version: "a2e-v2" })).toBe("Native audio");
    expect(rv(imagePort.hint, { gmode: "extend-video" })).toMatch(/Optional/i);
    expect(rv(imagePort.hint, { gmode: "image-to-video" })).toMatch(/Required/i);

    const n = model("a2e-video", { model_version: "a2e-v2", gmode: "text-to-video" });
    useStore.getState().updateParams(n.id, { model_version: "a2e" });
    expect(useStore.getState().nodes.find((x) => x.id === n.id)?.data.params.gmode).toBe("image-to-video");

    const flf = model("a2e-video", { model_version: "a2e-v2", gmode: "first-last-frame", video_time: 5 });
    expect(def.validate!({ model_version: "a2e-v2", gmode: "first-last-frame", video_time: 5 }, { image: ["https://example.test/a.png"], endImage: [] })).toMatch(/end image/i);
    useStore.getState().updateData(flf.id, { manual: { image: "https://example.test/a.png", endImage: "https://example.test/b.png" } });
    const flfDefault = await buildRequest(flf.id, true);
    expect(flfDefault.body.skip_face_enhance).toBeUndefined();
    useStore.getState().updateParams(flf.id, { skip_face_enhance: true });
    const flfSkip = await buildRequest(flf.id, true);
    expect(flfSkip.body.skip_face_enhance).toBe(true);
  });
});

describe("Wan 2.6 Reference wire payload", () => {
  it("keeps duration as the API's string enum, zeroes image reference durations, and forces audio for Standard", async () => {
    const flash = withPrompt(model("wan-2.6-r2v", {
      model: "wan2.6-r2v-flash",
      duration: "5",
      resolution: "720p",
      aspect_ratio: "16:9",
      shot_type: "multi",
      audio: true,
    }));
    const rFlash = await buildRequest(flash.id, true);
    expect(rFlash.error).toBeUndefined();
    expect(rFlash.body).toMatchObject({
      model: "wan2.6-r2v-flash",
      duration: "5",
      resolution: "720p",
      aspect_ratio: "16:9",
      shot_type: "multi",
      audio: true,
      reference_durations: [0],
    });
    expect(typeof rFlash.body.duration).toBe("string");

    const std = withPrompt(model("wan-2.6-r2v", {
      model: "wan2.6-r2v",
      duration: "10",
      audio: false,
    }));
    const rStd = await buildRequest(std.id, true);
    expect(rStd.error).toBeUndefined();
    expect(rStd.body.duration).toBe("10");
    expect(typeof rStd.body.duration).toBe("string");
    expect(rStd.body.audio).toBe(true);
  });

  it("caps video reference_durations at 5 / reference count", async () => {
    const def = getDef("wan-2.6-r2v")!;
    const body = await def.build(
      { model: "wan2.6-r2v-flash", duration: "5", resolution: "720p", aspect_ratio: "16:9", shot_type: "single", audio: true },
      { refs: ["https://example.test/a.mp4", "https://example.test/b.mp4"] },
      { prompt: "character1 meets character2", title: "R2V", preview: true, typeOf: () => "video", duration: async () => 12, imageSize: async () => ({ w: 0, h: 0 }) },
    );
    expect(body.reference_durations).toEqual([2.5, 2.5]);
  });
});

describe("Wan 2.5 / 2.6 / 2.7 (/v1/userWan25/start) wire payload", () => {
  it("keeps duration as a string enum across Wan 2.5, Wan 2.6, and all Wan 2.7 modes while Wan Spicy stays numeric", async () => {
    for (const [id, params] of [
      ["wan-2.5", { duration: "5" }],
      ["wan-2.6", { model: "wan2.6-i2v", duration: "5" }],
      ["wan-2.6", { model: "wan2.6-i2v-flash", duration: "10" }],
      ["wan-2.7", { task_type: "text_to_video", duration: "5" }],
      ["wan-2.7", { task_type: "first_frame", duration: "5" }],
      ["wan-2.7", { task_type: "first_last_frame", duration: "5" }],
      ["wan-2.7", { task_type: "video_extend", duration: "5" }],
      ["wan-2.7", { task_type: "video_edit", duration: "5" }],
    ] as [string, Record<string, any>][]) {
      const n = withPrompt(model(id, params));
      const { body, error } = await buildRequest(n.id, true);
      expect(error, `${id} ${JSON.stringify(params)}`).toBeUndefined();
      expect(body.duration, `${id} ${JSON.stringify(params)}`).toBe(params.duration);
      expect(typeof body.duration, `${id} ${JSON.stringify(params)}`).toBe("string");
    }

    const img = makeNode("media", { x: -400, y: 200 }, { media: "image" });
    img.data.items = [{ id: "i1", url: "https://example.test/ref.png", name: "ref.png", kind: "image" }];
    useStore.getState().addNode(img);
    const refNode = withPrompt(model("wan-2.7", { task_type: "reference_image", duration: "5" }));
    useStore.getState().connect({ source: img.id, target: refNode.id, targetHandle: "refImages", sourceHandle: null } as any);
    const refBuilt = await buildRequest(refNode.id, true);
    expect(refBuilt.error).toBeUndefined();
    expect(refBuilt.body.duration).toBe("5");
    expect(typeof refBuilt.body.duration).toBe("string");
    expect(refBuilt.body.reference_media).toEqual([{ type: "reference_image", url: "https://example.test/ref.png" }]);

    const spicy = withPrompt(model("wan-spicy", { model: "wan2.7-i2v-spicy", duration_s: "5" }));
    const spicyBuilt = await buildRequest(spicy.id, true);
    expect(spicyBuilt.error).toBeUndefined();
    expect(spicyBuilt.body.duration).toBe(5);
    expect(typeof spicyBuilt.body.duration).toBe("number");
  });

  it("validates Wan 2.7 Edit and video-reference duration caps", () => {
    const def = getDef("wan-2.7")!;
    expect(def.validate?.({ task_type: "video_edit", resolution: "720p", duration: "15" }, { refImages: [], refVideos: [] })).toContain("5–10s");
    expect(def.validate?.({ task_type: "video_edit", resolution: "720p", duration: "4" }, { refImages: [], refVideos: [] })).toContain("5–10s");
    expect(def.validate?.({ task_type: "reference_image", resolution: "720p", duration: "15" }, { refImages: [], refVideos: ["https://example.test/v.mp4"] })).toContain("2–10s");
    expect(def.validate?.({ task_type: "reference_image", resolution: "720p", duration: "15" }, { refImages: ["https://example.test/i.png"], refVideos: [] })).toBeUndefined();
  });
});

describe("Wan 3.0 & Wan 3.0 Prime (/v1/userWan30/start) wire payload", () => {
  it("keeps integer parameters.duration (including -1), uppercase resolution, and clean media across both tiers and all 4 modes", async () => {
    for (const mdl of ["wan3.0-video", "wan3.0-video-prime"]) {
      const t2v = withPrompt(model("wan-3.0", { model: mdl, mode: "text-to-video", resolution: "1080P", duration: "5" }));
      const rT2v = await buildRequest(t2v.id, true);
      expect(rT2v.error).toBeUndefined();
      expect(rT2v.body).toMatchObject({
        model: mdl,
        mode: "text-to-video",
        input: { prompt: "a cinematic shot, 35mm" },
        parameters: { resolution: "1080P", ratio: "adaptive", duration: 5, audio: true, prompt_extend: false },
      });
      expect(typeof rT2v.body.parameters.duration).toBe("number");
      expect(rT2v.body).not.toHaveProperty("negative_prompt");

      const auto = withPrompt(model("wan-3.0", { model: mdl, mode: "text-to-video", resolution: "720P", auto_duration: true }));
      const rAuto = await buildRequest(auto.id, true);
      expect(rAuto.error).toBeUndefined();
      expect(rAuto.body.parameters.duration).toBe(-1);
      expect(typeof rAuto.body.parameters.duration).toBe("number");

      const img = makeNode("media", { x: -400, y: 200 }, { media: "image" });
      img.data.items = [{ id: "i1", url: "https://example.test/first.png", name: "first.png", kind: "image" }];
      const img2 = makeNode("media", { x: -400, y: 320 }, { media: "image" });
      img2.data.items = [{ id: "i2", url: "https://example.test/last.png", name: "last.png", kind: "image" }];
      useStore.getState().addNode(img);
      useStore.getState().addNode(img2);

      const ff = withPrompt(model("wan-3.0", { model: mdl, mode: "first-frame", resolution: "480P", duration: "10" }));
      useStore.getState().connect({ source: img.id, target: ff.id, targetHandle: "firstFrame", sourceHandle: null } as any);
      const rFf = await buildRequest(ff.id, true);
      expect(rFf.error).toBeUndefined();
      expect(rFf.body.input.media).toEqual([{ type: "first_frame", url: "https://example.test/first.png" }]);
      expect(rFf.body.parameters.duration).toBe(10);

      const flf = withPrompt(model("wan-3.0", { model: mdl, mode: "first-last-frames", resolution: "1080P", duration: "5" }));
      useStore.getState().connect({ source: img.id, target: flf.id, targetHandle: "firstFrame", sourceHandle: null } as any);
      useStore.getState().connect({ source: img2.id, target: flf.id, targetHandle: "lastFrame", sourceHandle: null } as any);
      const rFlf = await buildRequest(flf.id, true);
      expect(rFlf.error).toBeUndefined();
      expect(rFlf.body.input.media).toEqual([
        { type: "first_frame", url: "https://example.test/first.png" },
        { type: "last_frame", url: "https://example.test/last.png" },
      ]);

      const vid = makeNode("media", { x: -400, y: 440 }, { media: "video" });
      vid.data.items = [{ id: "v1", url: "https://example.test/ref.mp4", name: "ref.mp4", kind: "video" }];
      const aud = makeNode("media", { x: -400, y: 560 }, { media: "audio" });
      aud.data.items = [{ id: "a1", url: "https://example.test/ref.mp3", name: "ref.mp3", kind: "audio" }];
      useStore.getState().addNode(vid);
      useStore.getState().addNode(aud);

      const ref = withPrompt(model("wan-3.0", { model: mdl, mode: "reference", resolution: "1080P", duration: "5" }));
      useStore.getState().connect({ source: img.id, target: ref.id, targetHandle: "refImages", sourceHandle: null } as any);
      useStore.getState().connect({ source: vid.id, target: ref.id, targetHandle: "refVideos", sourceHandle: null } as any);
      useStore.getState().connect({ source: aud.id, target: ref.id, targetHandle: "refAudios", sourceHandle: null } as any);
      const rRef = await buildRequest(ref.id, true);
      expect(rRef.error).toBeUndefined();
      expect(rRef.body.input.media).toEqual([
        { type: "reference_image", url: "https://example.test/first.png" },
        { type: "reference_video", url: "https://example.test/ref.mp4", duration: 5 },
        { type: "reference_audio", url: "https://example.test/ref.mp3", duration: 5 },
      ]);
    }
  });

  it("validates Wan 3.0 resolution and duration bounds", () => {
    const def = getDef("wan-3.0")!;
    const empty = { refImages: [], refVideos: [], refAudios: [] };
    expect(def.validate?.({ mode: "text-to-video", resolution: "720p", duration: "5" }, empty)).toContain("480P, 720P, or 1080P");
    expect(def.validate?.({ mode: "text-to-video", resolution: "1080P", duration: "1" }, empty)).toContain("2–30s");
    expect(def.validate?.({ mode: "text-to-video", resolution: "1080P", duration: "31" }, empty)).toContain("2–30s");
    expect(def.validate?.({ mode: "text-to-video", resolution: "1080P", duration: "5.5" }, empty)).toContain("2–30s");
    expect(def.validate?.({ mode: "text-to-video", resolution: "1080P", auto_duration: true, duration: "1" }, empty)).toBeUndefined();
    expect(def.validate?.({ mode: "reference", resolution: "1080P", duration: "5" }, empty)).toContain("at least one asset");
  });
});

describe("Hailuo 2.3 (/v1/hailuoVideo/start) wire payload", () => {
  it("keeps duration as a string enum across standard and pro tiers and validates unsupported combos", async () => {
    const img = makeNode("media", { x: -400, y: 200 }, { media: "image" });
    img.data.items = [{ id: "i1", url: "https://example.test/frame.png", name: "frame.png", kind: "image" }];
    useStore.getState().addNode(img);

    for (const [tier, dur, res] of [
      ["standard", "6", "768P"],
      ["standard", "6", "1080P"],
      ["standard", "10", "768P"],
      ["pro", "6", "768P"],
      ["pro", "6", "1080P"],
      ["pro", "10", "768P"],
    ] as [string, string, string][]) {
      const n = withPrompt(model("hailuo-2.3", { model: tier, duration: dur, resolution: res }));
      useStore.getState().connect({ source: img.id, target: n.id, targetHandle: "image", sourceHandle: null } as any);
      const { body, error } = await buildRequest(n.id, true);
      expect(error, `${tier} ${dur}s ${res}`).toBeUndefined();
      expect(body).toMatchObject({
        prompt: "a cinematic shot, 35mm",
        image_url: "https://example.test/frame.png",
        model: tier,
        duration: dur,
        resolution: res,
      });
      expect(typeof body.duration, `${tier} ${dur}s ${res}`).toBe("string");
    }

    const numericImported = withPrompt(model("hailuo-2.3", { model: "standard", duration: 6 as any, resolution: "768P" }));
    useStore.getState().connect({ source: img.id, target: numericImported.id, targetHandle: "image", sourceHandle: null } as any);
    const importedRes = await buildRequest(numericImported.id, true);
    expect(importedRes.error).toBeUndefined();
    expect(importedRes.body.duration).toBe("6");
    expect(typeof importedRes.body.duration).toBe("string");

    const def = getDef("hailuo-2.3")!;
    expect(def.validate?.({ model: "standard", duration: "10", resolution: "1080P" }, { image: ["https://example.test/frame.png"] })).toContain("1080P");
    expect(def.validate?.({ model: "pro", duration: "6", resolution: "768P" }, { image: ["   "] })).toContain("non-blank");
  });
});

/**
 * A2E declares duration/number fields as integers. Controls store text, so every model used
 * to send "5" — which the API rejects with a bare "Validation Failed". This is the whole-set
 * guard so one new model cannot reintroduce it.
 */
describe("numeric fields are sent as numbers", () => {
  const NUMERIC =
    /^(duration|duration_s|duration_sel|video_time|video_time_sel|video_time_ext|number_of_images|max_images|n|num_images|num_outputs|count|width|height|seed|fps|frame_rate|num_frames)$/;
  const STRING_DURATION_MODELS = new Set(["grok-video", "hailuo-2.3", "wan-2.6-r2v", "wan-2.5", "wan-2.6", "wan-2.7"]);

  it("no model sends a numeric field as a string, except schema-declared duration string enums", async () => {
    const offenders: string[] = [];
    for (const def of MODELS.filter((m) => m.kind === "video" || m.kind === "image")) {
      const n = withPrompt(model(def.id));
      const { body } = await buildRequest(n.id, true).catch(() => ({ body: null } as any));
      if (!body) continue;
      const walk = (o: any, path: string) => {
        if (!o || typeof o !== "object") return;
        for (const [k, v] of Object.entries(o)) {
          const stringDurationEnum = STRING_DURATION_MODELS.has(def.id) && k === "duration";
          if (NUMERIC.test(k) && typeof v === "string" && !stringDurationEnum) offenders.push(`${def.id}.${path}${k} = ${JSON.stringify(v)}`);
          if (typeof v === "object") walk(v, `${path}${k}.`);
        }
      };
      walk(body, "");
    }
    expect(offenders).toEqual([]);
  });

  it("leaves a non-numeric value alone instead of turning it into NaN", async () => {
    const n = withPrompt(model("kling-4.0", { duration: "auto" }));
    const { body } = await buildRequest(n.id, true);
    const json = JSON.stringify(body);
    expect(json).not.toContain("NaN");
  });

  it("normalizes Kling 3.0 motion-control off unsupported 4K and fast tier", async () => {
    const mc = withPrompt(model("kling-3.0", { mode: "motion-control", model_version: "fast", quality_mode: "4k" }));
    const { body: mcBody } = await buildRequest(mc.id, true);
    expect(mcBody.model_version).toBe("standard");
    expect(mcBody.quality_mode).toBe("std");
    expect(mcBody.duration).toBeUndefined();

    const t2v = withPrompt(model("kling-3.0", { mode: "text-to-video", model_version: "standard", quality_mode: "4k" }));
    const { body: t2vBody } = await buildRequest(t2v.id, true);
    expect(t2vBody.quality_mode).toBe("4k");
  });

  it("hides Generate sound on Kling 2.6 Standard and sends sound: false", async () => {
    const { visibleFields } = await import("../src/lib/registry");
    const def = getDef("kling-2.6")!;
    expect(visibleFields(def, { mode: "motion-control", quality_mode: "std" }).some((f) => f.key === "sound")).toBe(false);
    expect(visibleFields(def, { mode: "motion-control", quality_mode: "pro" }).some((f) => f.key === "sound")).toBe(true);

    const std = withPrompt(model("kling-2.6", { mode: "motion-control", quality_mode: "std", sound: true }));
    expect((await buildRequest(std.id, true)).body.sound).toBe(false);

    const pro = withPrompt(model("kling-2.6", { mode: "motion-control", quality_mode: "pro", sound: true }));
    expect((await buildRequest(pro.id, true)).body.sound).toBe(true);
  });
});
