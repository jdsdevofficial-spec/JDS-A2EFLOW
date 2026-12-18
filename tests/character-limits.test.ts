import { beforeEach, describe, expect, it } from "vitest";
import { useStore } from "../src/lib/store";
import { MODELS, getDef } from "../src/lib/registry";
import { buildRequest } from "../src/lib/build";
import { overLimit, textLengths, textLimits } from "../src/lib/limits";

/**
 * Character limits.
 *
 * Every case here asserts the *request body*, because the whole point is that a prompt can arrive
 * three ways — typed, wired from a Prompt node, wired from a parser address — and a check that reads
 * one of those is a check that misses the other two. A test of the model's `textLimits` field would
 * pass while the body went out at 9,000 characters.
 */

const load = (nodes: any[], edges: any[] = []) => {
  useStore.getState().set({ runtime: {} });
  useStore.getState().load({ name: "limits", nodes, edges } as any, { force: true });
};

// Wan image-to-video requires a start image; supplying it keeps every failure in this file a length
// failure rather than a missing-input one.
const IMG = "https://cdn.test/start.png";
const model = (params: Record<string, any> = {}) => ({
  id: "m", type: "model", position: { x: 400, y: 0 }, data: { modelId: "wan-2.6", params, manual: { image: IMG } },
});

const a2e = (params: Record<string, any> = {}) => ({
  id: "m", type: "model", position: { x: 400, y: 0 }, data: { modelId: "a2e-video", params, manual: { image: IMG } },
});

const promptNode = (id: string, text: string, y = 0) => ({
  id, type: "prompt", position: { x: 0, y }, data: { text },
});

const wire = (source: string, target = "m", targetHandle = "prompt", sourceHandle = "out") => ({
  id: `${source}-${targetHandle}`, source, target, sourceHandle, targetHandle,
});

beforeEach(() => load([]));

describe("which limits are declared", () => {
  it("counts the A2E prompt limits", () => {
    const ls = textLimits(getDef("a2e-video")!, {});
    expect(ls.map((l) => [l.key, l.max])).toEqual([
      ["prompt", 2000],
      ["negative_prompt", 200],
    ]);
  });

  it("silently cuts at 1,000 on every Wan model except 3.0, which takes 20,000", () => {
    // Wan is one group with two limits, and the split is by version, not by endpoint: 3.0's two tiers
    // both take 20,000, and everything else takes 1,000. Walked as a group so a Wan model added later
    // cannot land in neither half.
    const wan = MODELS.filter((m) => m.group === "Wan");
    expect(wan.length).toBeGreaterThanOrEqual(8);
    for (const m of wan) {
      const ls = textLimits(m, {});
      if (m.id === "wan-3.0") {
        // 3.0 nests its prompt under `input`, which is why the key is a path.
        expect(ls, m.id).toEqual([{ key: "input.prompt", max: 20000, source: "Wan 3.0" }]);
      } else if (m.id === "wan-2.6-image" || m.id === "wan-2.7-image") {
        // The image endpoints take 5,000 where every Wan video endpoint takes 1,000 — same brand,
        // different ceiling. Asserted here too so the split cannot drift.
        expect(ls, m.id).toEqual([{ key: "prompt", max: 5000, source: "Wan Image" }]);
      } else {
        expect(ls, m.id).toEqual([{ key: "prompt", max: 1000, source: "Wan" }]);
      }
    }
    // Both 3.0 tiers share the larger limit — Prime is not a separate cap.
    const def = getDef("wan-3.0")!;
    for (const model of ["wan3.0-video", "wan3.0-video-prime"]) {
      expect(textLimits(def, { model }), model).toEqual([{ key: "input.prompt", max: 20000, source: "Wan 3.0" }]);
    }
  });

  it("carries 5,000 on every Seedance model, walked as a group", () => {
    // Walked rather than listed, so a Seedance model added later cannot arrive without the limit and
    // quietly send 9,000 characters into a refusal.
    const seedance = MODELS.filter((m) => m.group === "Seedance");
    expect(seedance.length).toBeGreaterThanOrEqual(3);
    for (const m of seedance) {
      expect(textLimits(m, {}), m.id).toEqual([{ key: "prompt", max: 5000, source: "Seedance" }]);
    }
  });

  it("carries Kling's four limits, walked as a group", () => {
    const kling = MODELS.filter((m) => m.group === "Kling");
    expect(kling.length).toBeGreaterThanOrEqual(4);
    const expectBy: Record<string, any> = {
      "kling-2.6": [{ key: "prompt", max: 1000, source: "Kling" }],
      "kling-3.0": [{ key: "prompt", max: 1000, source: "Kling" }],
      "kling-omni": [
        { key: "prompt", max: 2500, source: "Kling Omni" },
        // A storyboard carries one prompt per shot, and each is sent on its own.
        { key: "multi_prompt[].prompt", max: 2500, source: "Kling Omni" },
      ],
      "kling-4.0": [{ key: "prompt", max: 26000, source: "Kling 4.0" }],
    };
    for (const m of kling) {
      if (!expectBy[m.id]) continue; // kling-image is in the registry's Kling group but has no prompt cap
      expect(textLimits(m, {}), m.id).toEqual(expectBy[m.id]);
    }
    for (const id of Object.keys(expectBy)) expect(kling.some((m) => m.id === id), id).toBe(true);
  });

  it("carries the single-model video limits", () => {
    const expectBy: Record<string, number> = {
      "veo-3.1": 500,
      "happyhorse": 2500,
      "happy-wan": 20000,
      "grok-video": 5000,
      "hailuo-2.3": 5000,
      "minimax-h3": 7000,
    };
    for (const [id, max] of Object.entries(expectBy)) {
      const ls = textLimits(getDef(id)!, {});
      expect(ls, id).toHaveLength(1);
      expect(ls[0], id).toMatchObject({ key: "prompt", max });
    }
  });

  it("follows the selected model where the limit differs per version", () => {
    const n = (id: string, params: Record<string, any> = {}) => {
      const ls = textLimits(getDef(id)!, params);
      return ls.length ? ls[0].max : null;
    };
    // Fixed across every version.
    expect(n("seedream", { model_version: "4.5" })).toBe(2500);
    expect(n("seedream", { model_version: "5.5" })).toBe(2500);
    expect(n("qwen-image", { model: "qwen-image-2.0" })).toBe(1000);
    expect(n("qwen-image", { model: "qwen-image-3.0-pro" })).toBe(1000);
    // Per version.
    expect(n("kling-image", { model: "kling-image-3.0" })).toBe(2000);
    expect(n("kling-image", { model: "kling-image-4.0" })).toBe(50000);
    expect(n("flux", { model: "flux-2-pro" })).toBe(2000);
    expect(n("flux", { model: "flux-3-klein" })).toBe(5000);
    // GPT Image: 1.5 and 2 share 3,000; every 2.5 is 20,000; every 2.6 is 32,000, tiers included.
    for (const model of ["gpt-image-1.5", "gpt-image-2"]) expect(n("gpt-image", { model }), model).toBe(3000);
    for (const model of ["gpt-image-2.5-flare", "gpt-image-2.5-sunburst"]) expect(n("gpt-image", { model }), model).toBe(20000);
    for (const model of ["gpt-image-2.6-flare", "gpt-image-2.6-sunburst", "gpt-image-2.6-economy"]) expect(n("gpt-image", { model }), model).toBe(32000);
    // Nano Banana: every version 2,000, 2.1 takes 20,000.
    for (const model of ["nano-banana", "nano-banana-pro", "nano-banana-2", "nano-banana-2-lite"]) expect(n("nano-banana", { model }), model).toBe(2000);
    expect(n("nano-banana", { model: "nano-banana-2-1" })).toBe(20000);
  });

  it("gives each A2E Image tier its own ceiling", () => {
    // One select over four back ends: v1 and v2 take 2,500, v3 takes 8,192, Z-Image takes 2,500.
    const n = (model_type: string) => {
      const ls = textLimits(getDef("a2e-image")!, { model_type });
      return ls.length ? ls[0].max : null;
    };
    expect(n("a2e")).toBe(2500);
    expect(n("a2e-v2")).toBe(2500);
    expect(n("a2e-v3")).toBe(8192);
    expect(n("zimage")).toBe(2500);
    expect(textLimits(getDef("grok-image")!, {})).toEqual([{ key: "prompt", max: 8000, source: "Grok Image" }]);
  });

  it("measures TTS on `msg`, which is what it sends", () => {
    // The text goes out as `msg`, not `prompt`. A limit keyed `prompt` would have been declared,
    // rendered as a counter, and never once fired — the same trap as the negative-prompt port.
    expect(textLimits(getDef("tts")!, {})).toEqual([{ key: "msg", max: 1000, source: "A2E TTS" }]);
  });

  it("takes Seed Audio's version and mode into account", () => {
    const limit = (params: Record<string, any>) => {
      const ls = textLimits(getDef("seed-audio")!, params);
      return ls.length ? [ls[0].key, ls[0].max] : null;
    };
    expect(limit({ model_version: "seed-audio-1.0", mode: "generate" })).toEqual(["text_prompt", 1000]);
    expect(limit({ model_version: "seed-audio-1.5", mode: "generate" })).toEqual(["text_prompt", 10000]);
    // Dubbing and separate-stems send no prompt at all — `text_prompt` is an empty string in both —
    // so there is nothing to limit. Dubbing is 1.5-only; a 1.0 node is normalised back to generate.
    expect(limit({ model_version: "seed-audio-1.5", mode: "dubbing" })).toBe(null);
    // Separate-stems still sends the text, so it is checked.
    expect(limit({ model_version: "seed-audio-1.5", mode: "separate" })).toEqual(["text_prompt", 10000]);
  });

  it("gives Wan's image models their own 5,000, not the video group's 1,000", () => {
    // Same brand, different endpoint, different ceiling. Copying the video constant would have been
    // wrong in the direction that refuses prompts the image API accepts.
    for (const id of ["wan-2.6-image", "wan-2.7-image"]) {
      expect(textLimits(getDef(id)!, {}), id).toEqual([{ key: "prompt", max: 5000, source: "Wan Image" }]);
    }
  });

  it("caps Product Avatar's optional extra prompt at 200", () => {
    expect(textLimits(getDef("product-avatar")!, {})).toEqual([{ key: "prompt", max: 200, source: "Product Avatar" }]);
    // Measured against a body of the shape Product Avatar builds: the prompt is the only text in it.
    const over = overLimit({ prompt: "x".repeat(250), product_rect: { x: 0, y: 0 } }, textLimits(getDef("product-avatar")!, {}));
    expect(over[0]).toMatchObject({ key: "prompt", used: 250, max: 200, excess: 50 });
  });

  it("has no prompt at all on the tools that take none", () => {
    // These carry images or video only — no text port and no text field — so a limit here would
    // have nothing to measure and no box to show it under. Asserted so a later edit cannot add a
    // prompt field without deciding what its limit is. (The likeness tools that shared this shape
    // left the product on 2026-12-05 — see src/lib/safety.ts.)
    for (const id of ["upscale", "bg-removal"]) {
      const def = getDef(id)!;
      expect(def.ports.filter((p) => p.textKey), id).toEqual([]);
      expect(def.fields.filter((f) => f.type === "textarea"), id).toEqual([]);
    }
  });

  it("carries each tool's limits, resolved by version where they differ", () => {
    const fmt = (id: string, params: Record<string, any> = {}) =>
      textLimits(getDef(id)!, params).map((l) => `${l.key}=${l.max}`).join(",");
    // The positive prompt goes out as `positive_prompt` on this model.
    expect(fmt("motion-transfer")).toBe("positive_prompt=200");
    expect(fmt("talking-photo", { product_version: "v1" })).toBe("prompt=500");
    expect(fmt("talking-photo", { product_version: "v2" })).toBe("prompt=500");
    expect(fmt("talking-video")).toBe("prompt=500");
    expect(fmt("caption-removal")).toBe("");
  });

  it("declares nothing for a model whose provider publishes no limit", () => {
    // A guessed number trains the user to ignore amber, so a model with no documented number has no
    // limit at all rather than a round one. The image and audio models are the remaining set: none of
    // their endpoints state a maximum.
    for (const id of ["bg-removal", "suno", "caption-removal"]) {
      expect(textLimits(getDef(id)!, {}), id).toEqual([]);
    }
  });
});

describe("the request body is what gets measured", () => {
  it("sends a prompt under the limit without complaint", async () => {
    load([promptNode("p", "a fox in snow"), model()], [wire("p")]);
    const { body, error, over } = await buildRequest("m", false);
    expect(body.prompt).toBe("a fox in snow");
    expect(error).toBeUndefined();
    expect(over).toEqual([]);
  });

  it("refuses a wired prompt that Wan will not take", async () => {
    load([promptNode("p", "x".repeat(1100)), model()], [wire("p")]);
    let r = await buildRequest("m", false);
    expect(r.body.prompt).toHaveLength(1100);
    expect(r.over).toHaveLength(1);
    expect(r.over[0]).toMatchObject({ key: "prompt", used: 1100, max: 1000, excess: 100 });
    // Says what happens, and how much to cut — not just that something is wrong.
    expect(r.error).toContain("100");
    expect(r.error).toContain("1,000");
    // Exactly at the limit is fine: 1,000 is the last length Wan takes, not the first it refuses.
    load([promptNode("p", "x".repeat(1000)), model()], [wire("p")]);
    r = await buildRequest("m", false);
    expect(r.over).toEqual([]);
    expect(r.error).toBeUndefined();
  });

  it("counts box and wire together, because the provider receives both", async () => {
    // 999 wired + a newline + 2 typed = 1,002, over Wan's 1,000. Measuring either alone would pass.
    load([promptNode("p", "x".repeat(999)), model({ prompt: "ok" })], [wire("p")]);
    const { body, error } = await buildRequest("m", false);
    expect(body.prompt.length).toBeGreaterThan(1000);
    expect(error).toBeDefined();
  });

  it("still builds for preview, so the warning is visible while editing", async () => {
    load([promptNode("p", "x".repeat(1100)), model()], [wire("p")]);
    const { error, note, over } = await buildRequest("m", true);
    expect(error).toBeUndefined();
    expect(over).toHaveLength(1);
    // The note carries the same sentence, so a preview shows why the run will refuse.
    expect(note ?? "").toContain("1,000");
  });

  it("does not fail a run for a limit that rejects rather than truncates", async () => {
    // No model declares one today; the rule is asserted so adding one cannot silently start
    // blocking runs under a sentence that says the provider truncates.
    const over = overLimit({ prompt: "x".repeat(10) }, [{ key: "prompt", max: 5, source: "Test" }]);
    expect(over[0].truncates).toBe(false);
  });
});

describe("Seedance's 5,000 characters", () => {
  const seedance = () => ({
    id: "m", type: "model", position: { x: 400, y: 0 },
    // text-to-video needs no media input, so nothing but the length rule can fail these.
    data: { modelId: "seedance-2.0", params: {}, manual: {} },
  });

  it("passes at exactly 5,000, the last character that fits", async () => {
    load([promptNode("p", "x".repeat(5000)), seedance()], [wire("p")]);
    const { body, error, over } = await buildRequest("m", false);
    expect(body.prompt).toHaveLength(5000);
    expect(over).toEqual([]);
    expect(error).toBeUndefined();
  });

  it("refuses 5,001 and says how many to cut", async () => {
    load([promptNode("p", "x".repeat(5001)), seedance()], [wire("p")]);
    const { error, over } = await buildRequest("m", false);
    expect(over[0]).toMatchObject({ key: "prompt", used: 5001, max: 5000, excess: 1 });
    expect(error).toContain("5,001");
    expect(error).toContain("5,000");
  });

  it("counts a parser address, not the parser, for a Seedance node", async () => {
    // Two addresses of 4,000 each: the parser holds 8,000 characters, and neither address is over.
    const text = `[${"a".repeat(4000)}]\n[${"b".repeat(4000)}]`;
    load([
      { id: "pa", type: "parser", position: { x: 0, y: 0 }, data: { text, parse: { mode: "separator", separator: "[", bracketBlocks: true } } },
      seedance(),
    ], [{ id: "e", source: "pa", sourceHandle: "out-0", target: "m", targetHandle: "prompt" }]);
    const { body, over } = await buildRequest("m", false);
    expect(body.prompt).toHaveLength(4000);
    expect(over).toEqual([]);
  });
});

describe("audio bodies carry their text under their own key", () => {
  const node = (modelId: string, params: Record<string, any>, manual: Record<string, any> = {}) => ({
    id: "m", type: "model", position: { x: 400, y: 0 }, data: { modelId, params, manual },
  });

  it("refuses TTS text over 1,000 on the msg field", async () => {
    load([node("tts", { tts_id: "v1", msg: "x".repeat(1200) })]);
    const { body, error, over } = await buildRequest("m", false);
    expect(typeof body.msg).toBe("string");
    expect(body.prompt).toBeUndefined();
    expect(over[0]).toMatchObject({ key: "msg", used: 1200, max: 1000 });
    expect(error).toContain("1,000");
  });

  it("passes TTS text under the limit", async () => {
    load([node("tts", { tts_id: "v1", msg: "x".repeat(900) })]);
    expect((await buildRequest("m", false)).over).toEqual([]);
  });

  it("refuses Seed Audio 1.0 text over 1,000 and accepts 1.5 text up to 10,000", async () => {
    load([node("seed-audio", { model_version: "seed-audio-1.0", mode: "generate", prompt: "x".repeat(1200) })]);
    const one = await buildRequest("m", false);
    expect(one.body.text_prompt).toHaveLength(1200);
    expect(one.over[0]).toMatchObject({ key: "text_prompt", max: 1000 });

    load([node("seed-audio", { model_version: "seed-audio-1.5", mode: "generate", prompt: "x".repeat(9000) })]);
    const oneFive = await buildRequest("m", false);
    expect(oneFive.over).toEqual([]);
    expect(oneFive.error).toBeUndefined();
  });

  it("does not warn about text in a mode that sends none", async () => {
    // `text_prompt` is explicitly "" for dubbing and separate-stems. Measuring the box would warn
    // about text the request drops, which is a warning that can never be acted on.
    // Dubbing blanks `text_prompt` in the builder, and the empty string does not survive the body
    // cleanup — so the key is absent. Separate-stems still carries the text (the builder only blanks
    // it for dubbing), and 1.5's 10,000 covers 5,000, so it is under rather than exempt.
    load([node("seed-audio", { model_version: "seed-audio-1.5", mode: "dubbing", prompt: "x".repeat(5000) }, { dubVideo: "https://cdn.test/v.mp4" })]);
    const dub = await buildRequest("m", false);
    expect(dub.body.text_prompt).toBeUndefined();
    expect(dub.over).toEqual([]);

    load([node("seed-audio", { model_version: "seed-audio-1.5", mode: "separate", prompt: "x".repeat(12000) }, { sepAudio: "https://cdn.test/a.mp3" })]);
    const sep = await buildRequest("m", false);
    expect(sep.over.map((o) => o.key)).toEqual(["text_prompt"]);
  });
});

describe("tools send their prompts under their own keys", () => {
  const node = (modelId: string, params: Record<string, any>) => ({
    id: "m", type: "model", position: { x: 400, y: 0 },
    data: { modelId, params, manual: { image: "https://cdn.test/i.png", video: "https://cdn.test/v.mp4", audio: "https://cdn.test/a.mp3" } },
  });

  it("measures Motion Transfer on positive_prompt, which is what it sends", async () => {
    load([node("motion-transfer", { prompt: "x".repeat(250), timeout: 300 })]);
    const { body, error, over } = await buildRequest("m", false);
    expect(body.prompt).toBeUndefined();
    expect(body.positive_prompt).toHaveLength(250);
    expect(over.map((o) => o.key).sort()).toEqual(["positive_prompt"]);
    expect(error).toContain("positive prompt");
  });

  it("keeps a tool's v1 caps but allows v2's larger prompt", async () => {
    load([node("talking-photo", { product_version: "v1", prompt: "x".repeat(600), timeout: 300 })]);
    const v1 = await buildRequest("m", false);
    expect(v1.over.map((o) => o.key).sort()).toEqual(["prompt"]);

    load([node("talking-photo", { product_version: "v2", prompt: "x".repeat(400), timeout: 300 })]);
    const v2 = await buildRequest("m", false);
    expect(v2.over).toEqual([]);
    expect(v2.error).toBeUndefined();
  });

  it("does not warn about a negative prompt the request drops", async () => {
    // A v2 node may still hold a negative prompt in its params from an earlier v1 run. The build sends
    // none for v2, so the request carries none — warning about it would be a warning about nothing.
    load([node("talking-photo", { product_version: "v2", prompt: "short", negative_prompt: "y".repeat(900) })]);
    const photo = await buildRequest("m", false);
    expect(photo.body.negative_prompt).toBeUndefined();
    expect(photo.over).toEqual([]);
  });

  it("caps Talking Photo and Talking Video at 500", async () => {
    load([node("talking-photo", { product_version: "v1", prompt: "x".repeat(600) })]);
    const photo = await buildRequest("m", false);
    expect(photo.over.map((o) => `${o.key}=${o.max}`).sort()).toEqual(["prompt=500"]);

    load([node("talking-video", { prompt: "x".repeat(600) })]);
    const video = await buildRequest("m", false);
    expect(video.over.map((o) => `${o.key}=${o.max}`).sort()).toEqual(["prompt=500"]);
  });
});

describe("Kling Omni's storyboard", () => {
  const omni = (params: Record<string, any>) => ({
    id: "m", type: "model", position: { x: 400, y: 0 },
    data: { modelId: "kling-omni", params, manual: {} },
  });
  // Omni's duration select offers 5 / 10 / 15 and its validation requires the shots to sum to it.
  const threeShots = (prompts: string[]) => ({
    duration: 15, multi_shot: true, shot_type: "customize", prompt: "main",
    multi_prompt: prompts.map((prompt) => ({ prompt, duration: "5" })),
  });

  it("passes a storyboard whose shots all fit", async () => {
    load([omni(threeShots(["a", "b", "c"]))]);
    const { error, over } = await buildRequest("m", false);
    expect(over).toEqual([]);
    expect(error).toBeUndefined();
  });

  it("refuses the one shot that is too long, by number", async () => {
    // The shared prompt fits — 2,500 is the limit and it is short — so a check of the top-level key
    // alone would pass. It is the third shot that is 3,000 characters.
    load([omni(threeShots(["a", "b", "z".repeat(3000)]))]);
    const { body, error, over } = await buildRequest("m", false);
    expect(body.multi_prompt.map((s: any) => s.prompt.length)).toEqual([1, 1, 3000]);
    expect(over).toHaveLength(1);
    expect(over[0]).toMatchObject({ key: "multi_prompt[].prompt", used: 3000, max: 2500, index: 2 });
    expect(error).toContain("#3");
    expect(error).toContain("3,000");
  });

  it("measures every shot, not just the first", async () => {
    load([omni(threeShots(["a".repeat(2600), "b".repeat(2600), "c"]))]);
    const { over } = await buildRequest("m", false);
    expect(over.map((o) => o.index)).toEqual([0, 1]);
  });
});

describe("a parser's own text is never counted", () => {
  it("allows a parser holding far more than the limit, if no address is wired in", async () => {
    // 4,000 characters of source text, four addresses, and only a short one wired into the model.
    const text = Array.from({ length: 4 }, (_, i) => `[${"z".repeat(1000)}${i}]`).join("\n");
    load(
      [
        { id: "pa", type: "parser", position: { x: 0, y: 0 }, data: { text, parse: { mode: "separator", separator: "[", bracketBlocks: true } } },
        model(),
      ],
      [{ id: "e", source: "pa", sourceHandle: "out-1", target: "m", targetHandle: "prompt" }],
    );
    const { body, error } = await buildRequest("m", false);
    expect(body.prompt).toHaveLength(1001); // one address, not the whole parser
    expect(error).toBeDefined(); // 1,001 > 1,000 — the address is what is too long, not the parser
  });

  it("passes when the wired address fits, however long the rest of the parser is", async () => {
    const text = `[short]\n[${"z".repeat(3000)}]`;
    load(
      [
        { id: "pa", type: "parser", position: { x: 0, y: 0 }, data: { text, parse: { mode: "separator", separator: "[", bracketBlocks: true } } },
        model(),
      ],
      [{ id: "e", source: "pa", sourceHandle: "out-0", target: "m", targetHandle: "prompt" }],
    );
    const { body, error, over } = await buildRequest("m", false);
    expect(body.prompt).toBe("short");
    expect(over).toEqual([]);
    expect(error).toBeUndefined();
  });

  it("gives each node its own verdict, not one for the workflow", async () => {
    const text = `[a short one]\n[${"z".repeat(1200)}]`;
    const parser = { id: "pa", type: "parser", position: { x: 0, y: 0 }, data: { text, parse: { mode: "separator", separator: "[", bracketBlocks: true } } };
    const second = { id: "m2", type: "model", position: { x: 400, y: 300 }, data: { modelId: "wan-2.6", params: {}, manual: { image: IMG } } };
    load(
      [parser, model(), second],
      [
        { id: "e1", source: "pa", sourceHandle: "out-0", target: "m", targetHandle: "prompt" },
        { id: "e2", source: "pa", sourceHandle: "out-1", target: "m2", targetHandle: "prompt" },
      ],
    );
    expect((await buildRequest("m", false)).error).toBeUndefined();
    expect((await buildRequest("m2", false)).error).toBeDefined();
  });
});

describe("the counter shown while typing agrees with the body", () => {
  it("reads the same length the request will carry", async () => {
    load([promptNode("p", "wired text here"), model({ prompt: "and typed text" })], [wire("p")]);
    const node = useStore.getState().nodes.find((n) => n.id === "m")!;
    const shown = textLengths(node, getDef("wan-2.6")!);
    const { body } = await buildRequest("m", false);
    expect(shown.prompt).toBe(body.prompt.length);
  });

  it("counts a multi-prompt wire as the text it will send", async () => {
    const text = `[one]\n[two]`;
    load(
      [
        { id: "pa", type: "parser", position: { x: 0, y: 0 }, data: { text, parse: { mode: "separator", separator: "[", bracketBlocks: true } } },
        model(),
      ],
      [{ id: "e", source: "pa", sourceHandle: "out-0", target: "m", targetHandle: "prompt" }],
    );
    const node = useStore.getState().nodes.find((n) => n.id === "m")!;
    const { body } = await buildRequest("m", false);
    expect(textLengths(node, getDef("wan-2.6")!).prompt).toBe(body.prompt.length);
  });
});
