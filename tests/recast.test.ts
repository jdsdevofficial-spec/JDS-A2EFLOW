import { describe, expect, it } from "vitest";
import { buildRequest } from "../src/lib/build";
import { fresh, makeNode, model, useStore, withPrompt } from "./helpers";

/** Wire a media node into a port — the ids stay camelCase to match the safe-gate loader. */
function wire(targetId: string, handle: string, url: string, kind: "image" | "video") {
  const m = makeNode("media", { x: -400, y: 200 }, { media: kind });
  m.data.items = [{ id: handle, url, name: `m.${kind}`, kind }];
  useStore.getState().addNode(m);
  useStore.getState().connect({ source: m.id, target: targetId, targetHandle: handle, sourceHandle: null } as any);
}

describe("Actor Swap (recast)", () => {
  it("builds the v1 body with both media urls, prompt and timeout", async () => {
    fresh();
    const n = withPrompt(model("actorSwap", {}));
    wire(n.id, "image", "https://example.test/actor.jpg", "image");
    wire(n.id, "video", "https://example.test/clip.mp4", "video");
    const { body, error } = await buildRequest(n.id, false);
    expect(error).toBeUndefined();
    expect(body).toMatchObject({
      image_url: "https://example.test/actor.jpg",
      video_url: "https://example.test/clip.mp4",
      model_version: "v1",
      prompt: "a cinematic shot, 35mm",
      timeout: 300,
    });
    // negative_prompt stays out of the wire until the user writes one.
    expect(body).not.toHaveProperty("negative_prompt");
  });

  it("keeps negative_prompt on v1 and drops it on v2", async () => {
    fresh();
    const n = withPrompt(model("actorSwap", { negative_prompt: "blurry, distorted" }));
    wire(n.id, "image", "https://example.test/actor.jpg", "image");
    wire(n.id, "video", "https://example.test/clip.mp4", "video");
    const v1 = await buildRequest(n.id, false);
    expect(v1.error).toBeUndefined();
    expect(v1.body.negative_prompt).toBe("blurry, distorted");

    useStore.getState().updateParams(n.id, { model_version: "v2" });
    const v2 = await buildRequest(n.id, false);
    expect(v2.error).toBeUndefined();
    expect(v2.body.model_version).toBe("v2");
    expect(v2.body).not.toHaveProperty("negative_prompt");
  });

  it("requires a wired prompt on v1 but not on v2", async () => {
    fresh();
    const n = model("actorSwap", {});
    wire(n.id, "image", "https://example.test/actor.jpg", "image");
    wire(n.id, "video", "https://example.test/clip.mp4", "video");
    const v1 = await buildRequest(n.id, false);
    expect(v1.error).toBe("Prompt is required.");

    useStore.getState().updateParams(n.id, { model_version: "v2" });
    const v2 = await buildRequest(n.id, false);
    expect(v2.error).toBeUndefined();
    // V2 falls back to the provider's character-swap prompt when none is wired.
    expect(v2.body).not.toHaveProperty("prompt");
  });
});

describe("Head Swap (recast)", () => {
  it("builds the minimal two-image body", async () => {
    fresh();
    const n = model("headSwap", {});
    wire(n.id, "image", "https://example.test/head.jpg", "image");
    wire(n.id, "target", "https://example.test/body.jpg", "image");
    const { body, error } = await buildRequest(n.id, false);
    expect(error).toBeUndefined();
    expect(body).toMatchObject({
      image_url: "https://example.test/head.jpg",
      target_image_url: "https://example.test/body.jpg",
    });
    expect(Object.keys(body).sort()).toEqual(["image_url", "name", "target_image_url"]);
  });

  it("accepts a video through the same mixed target port", async () => {
    fresh();
    const n = model("headSwap", {});
    wire(n.id, "image", "https://example.test/head.jpg", "image");
    wire(n.id, "target", "https://example.test/scene.mp4", "video");
    const { body, error } = await buildRequest(n.id, false);
    expect(error).toBeUndefined();
    expect(body.target_image_url).toBe("https://example.test/scene.mp4");
  });

  it("refuses to build without both heads", async () => {
    fresh();
    const n = model("headSwap", {});
    wire(n.id, "target", "https://example.test/body.jpg", "image");
    const { error } = await buildRequest(n.id, false);
    expect(error).toMatch(/Source head: needs at least 1/);
  });
});
