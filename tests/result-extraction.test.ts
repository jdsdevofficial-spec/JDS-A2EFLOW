import { describe, expect, it } from "vitest";
import { extractResults } from "../src/lib/engine";
import { getDef } from "../src/lib/registry";

/**
 * Regression: a completed A2E render must land on the node with its preview.
 * The cover/poster A2E returns is not a result URL, but without it a video shows
 * a black player and a placeholder icon in the shelf.
 */
describe("result extraction carries the cover", () => {
  const def = getDef("a2e-video")!;

  it("captures cover_url alongside the video", () => {
    const res = extractResults(def, { video_url: "https://cdn.a2e.ai/x/clip.mp4", cover_url: "https://cdn.a2e.ai/x/cover.jpg" }, new Set());
    expect(res).toHaveLength(1);
    expect(res[0].url).toBe("https://cdn.a2e.ai/x/clip.mp4");
    expect(res[0].type).toBe("video");
    expect(res[0].cover).toBe("https://cdn.a2e.ai/x/cover.jpg");
  });

  it("accepts cover as an object with a url", () => {
    const res = extractResults(def, { result_url: "https://cdn.a2e.ai/y/out.mp4", cover: { url: "https://cdn.a2e.ai/y/p.jpg" } }, new Set());
    expect(res[0].cover).toBe("https://cdn.a2e.ai/y/p.jpg");
  });

  it("works without a cover", () => {
    const res = extractResults(def, { video_url: "https://cdn.a2e.ai/z/a.mp4" }, new Set());
    expect(res[0].cover).toBeUndefined();
    expect(res[0].url).toBe("https://cdn.a2e.ai/z/a.mp4");
  });

  it("still excludes URLs we sent from results", () => {
    const sent = new Set(["https://cdn.a2e.ai/in/frame.jpg"]);
    const res = extractResults(def, { video_url: "https://cdn.a2e.ai/z/a.mp4", result_url: "https://cdn.a2e.ai/in/frame.jpg" }, sent);
    expect(res.map((r) => r.url)).toEqual(["https://cdn.a2e.ai/z/a.mp4"]);
  });
});
