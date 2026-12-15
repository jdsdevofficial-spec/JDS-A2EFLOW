import { beforeEach, describe, expect, it } from "vitest";
import { makeNode, persistWorkflow, useStore } from "../src/lib/store";
import { setAuth } from "../src/lib/api";
import { runNode } from "../src/lib/engine";

/**
 * A chain: prompt → image model → video model.
 *
 * The bug: exec() checked "has upstream finished?" and refused with "Run upstream first"
 * *before* the line that runs upstream — so clicking Run on the second node never started
 * the first one. The order must be: generate upstream, then run this node with its output.
 */

let posts: string[] = [];
let imagePostBody: any = null;
let videoPostBody: any = null;

function server() {
  posts = [];
  imagePostBody = videoPostBody = null;
  (globalThis as any).fetch = async (url: any, init: any = {}) => {
    const u = String(url);
    const method = init.method ?? "GET";
    if (method === "POST") {
      posts.push(u);
      const body = init.body ? JSON.parse(init.body) : {};
      if (u.includes("Text2Image")) imagePostBody = body;
      if (u.includes("klingVideo")) videoPostBody = body;
      return ok({ code: 0, data: { _id: u.includes("Text2Image") ? "img_task" : "vid_task" } });
    }
    if (u.includes("img_task")) return ok({ code: 0, data: { current_status: "completed", result_image_urls: ["https://cdn.test/frame.png"] } });
    if (u.includes("vid_task")) return ok({ code: 0, data: { current_status: "completed", result_video_url: "https://cdn.test/clip.mp4" } });
    return ok({ code: 0, data: {} });
  };
}

const ok = (json: any) => ({ ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify(json) }) as any;

/** prompt → a2e-image → kling (kling is the node the user clicks Run on). */
function chain() {
  useStore.getState().load({ nodes: [], edges: [], name: "chain" } as any, { force: true });
  const p = makeNode("prompt", { x: 0, y: 0 });
  p.data.text = "a lighthouse at dusk";
  const img = makeNode("model", { x: 300, y: 0 }, { modelId: "a2e-image" });
  const vid = makeNode("model", { x: 600, y: 0 }, { modelId: "kling-4.0" });
  // Keyframes mode, otherwise the firstFrame port is hidden and the edge is rejected.
  vid.data.params = { ...vid.data.params, mode: "image-to-video" };
  useStore.getState().addNode(p);
  useStore.getState().addNode(img);
  useStore.getState().addNode(vid);
  // Kling needs its own prompt too, so the shape is prompt → image → prompt → video.
  const p2 = makeNode("prompt", { x: 450, y: 200 });
  p2.data.text = "slow push in, cinematic";
  useStore.getState().addNode(p2);
  useStore.getState().connect({ source: p.id, target: img.id, targetHandle: "prompt", sourceHandle: null } as any);
  useStore.getState().connect({ source: p2.id, target: vid.id, targetHandle: "prompt", sourceHandle: null } as any);
  useStore.getState().connect({ source: img.id, target: vid.id, targetHandle: "firstFrame", sourceHandle: "out" } as any);
  expect(useStore.getState().edges.length, "all three edges must connect").toBe(3);
  return { p, img, vid };
}

beforeEach(() => {
  setAuth("sk", "https://cheap.dev");
  useStore.getState().set({ apiKeySet: true });
  server();
});

describe("running the second node generates the first one", () => {
  it("submits upstream, waits, then sends its output downstream", async () => {
    const { img, vid } = chain();

    await runNode(vid.id);

    const imgRun = useStore.getState().runtime[img.id];
    const vidRun = useStore.getState().runtime[vid.id];
    expect(imgRun?.status, "upstream should have generated").toBe("done");
    expect(imgRun?.results?.[0].url).toBe("https://cdn.test/frame.png");
    expect(vidRun?.status, `downstream: ${vidRun?.error ?? ""}`).toBe("done");
    expect(vidRun?.results?.[0].url).toBe("https://cdn.test/clip.mp4");

    // The order matters: the image task must be submitted before the video task.
    const imgAt = posts.findIndex((u) => u.includes("Text2Image"));
    const vidAt = posts.findIndex((u) => u.includes("klingVideo"));
    expect(imgAt, "no image task was submitted").toBeGreaterThanOrEqual(0);
    expect(vidAt).toBeGreaterThan(imgAt);

    // …and the video request must carry the real upstream URL, not a placeholder.
    expect(JSON.stringify(videoPostBody)).toContain("https://cdn.test/frame.png");
    expect(JSON.stringify(videoPostBody)).not.toContain("placehold.co");
  });

  it("does not regenerate an upstream node that already finished", async () => {
    const { img, vid } = chain();
    await runNode(vid.id);
    const before = posts.filter((u) => u.includes("Text2Image")).length;

    await runNode(vid.id); // run the downstream again
    const after = posts.filter((u) => u.includes("Text2Image")).length;
    expect(after, "upstream must not be re-billed on a second downstream run").toBe(before);
  });

  it("stops at the failing upstream instead of sending a half-filled request", async () => {
    const { vid } = chain();
    (globalThis as any).fetch = async (url: any, init: any = {}) => {
      if ((init.method ?? "GET") === "POST" && String(url).includes("Text2Image")) {
        return { ok: false, status: 400, headers: { get: () => null }, text: async () => JSON.stringify({ code: 400, message: "bad request" }) } as any;
      }
      return ok({ code: 0, data: { _id: "x", current_status: "completed" } });
    };
    await runNode(vid.id);
    const vidRun = useStore.getState().runtime[vid.id];
    expect(vidRun?.status).toBe("error");
    expect(vidRun?.error).toMatch(/upstream/i);
    expect(posts.some((u) => u.includes("klingVideo")), "the video task must not be submitted").toBe(false);
  });
});
