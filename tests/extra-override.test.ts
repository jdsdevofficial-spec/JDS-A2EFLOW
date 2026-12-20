import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The Extra JSON override (`node.data.extra`) is the one way arbitrary keys reach a request
 * body — no editor writes it, so it only arrives inside imported workflow JSON. A legacy
 * export carried label-keyed fields ("generation mode") and old model fields (`model`,
 * `audio`, `sound`) into `POST /v1/userImage2Video/start`; the gateway answered with a bare
 * "Validation Failed" while a fresh node with the same settings ran fine.
 *
 * Three behaviours are pinned here:
 *   1. parseExtra drops keys that cannot name a wire field (whitespace in the name) and
 *      reports them;
 *   2. buildRequest names what the override actually put on the body, and `noExtra` builds
 *      as if the override were absent;
 *   3. the engine retries once without the override when a submission is bare-rejected —
 *      a rejected submission creates no task, so the retry cannot double-charge — and a
 *      rejection with no override still reports the submitted fields as before.
 */

const startBodies: any[] = [];
let rejectWhen: ((body: any) => boolean) | null = null;
let alwaysReject = false;

vi.mock("../src/lib/api", () => ({
  apiGateway: () => "cheapdev",
  DEFAULT_BASE: "https://cheap.dev",
  auth: { apiKey: "k", baseUrl: "https://cheap.dev" },
  setAuth: () => undefined,
  A2EError: class extends Error { status = 0; },
  TaskFailed: class extends Error {},
  looksLikeMedia: () => true,
  guessType: () => "image",
  probeDuration: async () => 5,
  probeImage: async () => ({ w: 1024, h: 1024 }),
  sleep: async () => undefined,
  a2e: vi.fn(async (path: string, opts: { body?: any } = {}) => {
    if (path.endsWith("/start")) {
      const body = opts.body ?? {};
      startBodies.push(body);
      const reject = alwaysReject || (rejectWhen?.(body) ?? false);
      if (reject) throw Object.assign(new Error("Validation Failed"), { traceId: "trace-extra-1" });
      return { code: 0, data: { _id: "task-" + Math.random().toString(36).slice(2, 8) } };
    }
    return {
      code: 0,
      data: { current_status: "completed", result_url: "https://cdn.example/out.mp4", result_image_url: "https://cdn.example/out.png" },
    };
  }),
}));

const videoNode = (extra?: string) => ({
  id: "v",
  type: "model",
  position: { x: 0, y: 0 },
  data: {
    modelId: "a2e-video",
    params: { model_version: "a2e", gmode: "image-to-video", video_time: "5", number_of_images: 1 },
    manual: {},
    ...(extra ? { extra } : {}),
  },
});
const imageNode = {
  id: "img",
  type: "media",
  position: { x: -400, y: 0 },
  data: { media: "image", items: [{ id: "i1", url: "https://example.test/frame.png", name: "frame.png" }] },
};
const imageEdge = { id: "e-img", source: "img", sourceHandle: null, target: "v", targetHandle: "image" };

beforeEach(() => {
  startBodies.length = 0;
  rejectWhen = null;
  alwaysReject = false;
});

describe("parseExtra sanitizes legacy overrides", () => {
  it("drops label-keyed fields and reports them, keeping real keys", async () => {
    const { parseExtra } = await import("../src/lib/build");
    const r = parseExtra(JSON.stringify({
      model: "a2e-v1",
      negative_prompt: "blurry",
      "generation mode": "image-to-video",
      "video time": "5",
    }));
    expect(r.ok).toBe(true);
    expect(r.value).toEqual({ model: "a2e-v1", negative_prompt: "blurry" });
    expect(r.dropped).toEqual(["generation mode", "video time"]);
  });

  it("keeps the invalid-JSON and non-object contracts unchanged", async () => {
    const { parseExtra } = await import("../src/lib/build");
    expect(parseExtra("not json").ok).toBe(false);
    expect(parseExtra("[1,2]").ok).toBe(false);
    expect(parseExtra("").ok).toBe(true);
    expect(parseExtra("").value).toEqual({});
    expect(parseExtra("").dropped).toEqual([]);
  });
});

describe("buildRequest reports what the override sends", () => {
  it("names sent and dropped override keys on the body, and noExtra ignores it entirely", async () => {
    const { fresh, model, makeNode, useStore } = await import("./helpers");
    const { buildRequest } = await import("../src/lib/build");
    fresh();
    const n = model("a2e-video", { model_version: "a2e", gmode: "image-to-video", video_time: 5, number_of_images: 1 });
    const img = makeNode("media", { x: -400, y: 100 }, { media: "image" });
    img.data.items = [{ id: "i1", url: "https://example.test/frame.png", name: "frame.png" }];
    useStore.getState().addNode(img);
    useStore.getState().connect({ source: img.id, target: n.id, targetHandle: "image", sourceHandle: null } as any);
    useStore.getState().updateData(n.id, {
      extra: JSON.stringify({
        model: "legacy-model",
        audio: false,
        "generation mode": "image-to-video",
        "image url": "https://example.test/frame.png",
      }),
    });

    const built = await buildRequest(n.id, false);
    expect(built.error).toBeUndefined();
    // Label-keyed junk never reaches the wire…
    expect(built.body).not.toHaveProperty("generation mode");
    expect(built.body).not.toHaveProperty("image url");
    // …while the rest of the override is still the user's escape hatch.
    expect(built.body.model).toBe("legacy-model");
    expect(built.body.audio).toBe(false);
    expect(built.extraKeys).toEqual(["model", "audio"]);
    expect(built.note).toContain("Extra JSON override sent: model, audio");
    expect(built.note).toContain("Extra JSON override dropped (not a field name): generation mode, image url");

    const clean = await buildRequest(n.id, false, { noExtra: true });
    expect(clean.error).toBeUndefined();
    expect(clean.body).not.toHaveProperty("model");
    expect(clean.body).not.toHaveProperty("audio");
    expect(clean.body.model_version).toBe("a2e");
    expect(clean.extraKeys).toEqual([]);
    expect(clean.note ?? "").not.toContain("Extra JSON override");
  });
});

describe("engine recovers from an override the gateway rejects", () => {
  it("retries once without the Extra override and finishes the node", async () => {
    const { useStore } = await import("../src/lib/store");
    const { runNode } = await import("../src/lib/engine");
    useStore.getState().load({
      name: "t",
      nodes: [imageNode, videoNode(JSON.stringify({ model: "legacy-model", "generation mode": "image-to-video" }))],
      edges: [imageEdge],
    } as any, { force: true });
    useStore.getState().set({ apiKeySet: true, modal: null, log: [] });
    // The gateway refuses any body still carrying the legacy `model` key.
    rejectWhen = (b) => "model" in b;

    await runNode("v").catch(() => undefined);

    const st = useStore.getState();
    expect(st.runtime["v"]?.status, `error: ${st.runtime["v"]?.error}`).toBe("done");
    expect(startBodies, "first attempt, then the clean retry").toHaveLength(2);
    expect(startBodies[0]).toHaveProperty("model", "legacy-model");
    expect(startBodies[1]).not.toHaveProperty("model");
    expect(startBodies[1]).toHaveProperty("model_version", "a2e");
    expect(startBodies[1]).toHaveProperty("image_url", "https://example.test/frame.png");
    expect(st.log.some((l) => l.msg.includes("retrying without the Extra JSON override (model)"))).toBe(true);
    expect(st.log.some((l) => l.msg.includes("Extra JSON override sent: model"))).toBe(true);
  });

  it("a rejection with no override still reports the submitted fields, without a retry", async () => {
    const { useStore } = await import("../src/lib/store");
    const { runNode } = await import("../src/lib/engine");
    useStore.getState().load({
      name: "t",
      nodes: [imageNode, videoNode()],
      edges: [imageEdge],
    } as any, { force: true });
    useStore.getState().set({ apiKeySet: true, modal: null, log: [] });
    alwaysReject = true;

    await runNode("v").catch(() => undefined);

    const st = useStore.getState();
    expect(st.runtime["v"]?.status).toBe("error");
    expect(st.runtime["v"]?.error).toContain("The API rejected the request as invalid (Validation Failed)");
    expect(st.runtime["v"]?.error).toContain("Submitted fields:");
    expect(st.runtime["v"]?.error).toContain("model_version");
    expect(st.runtime["v"]?.error).toContain("Trace ID: trace-extra-1");
    expect(startBodies, "nothing to retry without — one attempt only").toHaveLength(1);
  });
});
