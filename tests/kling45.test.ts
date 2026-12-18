import { describe, expect, it } from "vitest";
import { buildRequest } from "../src/lib/build";
import { fresh, makeNode, model, useStore, withPrompt } from "./helpers";

/**
 * Kling 4.5 Preview shares `/v1/klingVideo/start` with the 4.0 family but is a different contract:
 * version "4.5-preview", 3–45 s, 480p/1080p only, audio always on, and every legacy control
 * (quality_mode, model_version, seed, cfg_scale, output_mode, character_orientation) rejected.
 */
describe("Kling 4.5 Preview", () => {
  it("sends version 4.5-preview with duration, resolution and no legacy controls", async () => {
    fresh();
    const n = withPrompt(model("kling-4.5", {}));
    const { body, error } = await buildRequest(n.id, false);
    expect(error).toBeUndefined();
    expect(body).toMatchObject({
      mode: "text-to-video",
      version: "4.5-preview",
      prompt: "a cinematic shot, 35mm",
      duration: 30,
      resolution: "1080p",
      aspect_ratio: "adaptive",
    });
    for (const key of [
      "quality_mode",
      "model_version",
      "seed",
      "cfg_scale",
      "output_mode",
      "character_orientation",
      "sound",
    ]) {
      expect(body, key).not.toHaveProperty(key);
    }
  });

  it("clamps durations to the 3–45 second window", async () => {
    fresh();
    const n = withPrompt(model("kling-4.5", { duration: 60 }));
    const { body, error } = await buildRequest(n.id, false);
    expect(error).toBeUndefined();
    expect(body.duration).toBe(45);

    const low = withPrompt(model("kling-4.5", { duration: 1 }));
    const short = await buildRequest(low.id, false);
    expect(short.error).toBeUndefined();
    expect(short.body.duration).toBe(3);
  });

  it("requires a first frame on Image → Video and omits aspect_ratio there", async () => {
    fresh();
    const n = withPrompt(model("kling-4.5", { mode: "image-to-video" }));
    const missing = await buildRequest(n.id, false);
    // The port's own min fires before any body assembly.
    expect(missing.error).toMatch(/First frame: needs at least 1/);

    const img = makeNode("media", { x: -400, y: 200 }, { media: "image" });
    img.data.items = [{ id: "i1", url: "https://example.test/frame.png", name: "frame.png", kind: "image" }];
    useStore.getState().addNode(img);
    useStore.getState().connect({ source: img.id, target: n.id, targetHandle: "image", sourceHandle: null } as any);

    const { body, error } = await buildRequest(n.id, false);
    expect(error).toBeUndefined();
    expect(body).toMatchObject({ mode: "image-to-video", image_url: "https://example.test/frame.png" });
    expect(body).not.toHaveProperty("aspect_ratio");
    expect(body).not.toHaveProperty("end_image_url");
  });

  it("wires an optional end frame as end_image_url", async () => {
    fresh();
    const n = withPrompt(model("kling-4.5", { mode: "image-to-video" }));
    const wire = (handle: string, url: string) => {
      const m = makeNode("media", { x: -400, y: 200 }, { media: "image" });
      m.data.items = [{ id: handle, url, name: "f.png", kind: "image" }];
      useStore.getState().addNode(m);
      useStore.getState().connect({ source: m.id, target: n.id, targetHandle: handle, sourceHandle: null } as any);
    };
    wire("image", "https://example.test/first.png");
    wire("endImage", "https://example.test/last.png");

    const { body, error } = await buildRequest(n.id, false);
    expect(error).toBeUndefined();
    expect(body.image_url).toBe("https://example.test/first.png");
    expect(body.end_image_url).toBe("https://example.test/last.png");
  });
});
