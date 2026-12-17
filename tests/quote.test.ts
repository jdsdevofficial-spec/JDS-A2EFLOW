import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { quoteNode, totalQuote } from "../src/lib/quote";
import { useStore } from "../src/lib/store";
import * as api from "../src/lib/api";
import { featurePricing } from "../src/lib/api";
import { fresh, model, withPrompt } from "./helpers";

const q = (id: string) => useStore.getState().runtime[id]?.quote;

beforeEach(async () => {
  fresh();
  localStorage.removeItem("a2e-flow:prices");
  const catalog = {
    code: 0,
    data: {
      prices: {
        text2image_a2e_1k: { usd: 0.1, unit: "per_use" },
        text2image_a2e_v3_2k: { usd: 0.25, unit: "per_use" },
        kling40_flash_video_720p_per_second: { usd: 0.5, unit: "per_second" },
        image2video_base: { usd: 0.02, unit: "per_second" },
        wan27_image2video_720p_per_sec: { usd: 0.08, unit: "per_second" },
        happywan_video_480p_per_sec: { usd: 0.25, unit: "per_second" },
        happywan_video_720p_per_sec: { usd: 0.5, unit: "per_second" },
        happywan_video_1080p_per_sec: { usd: 1, unit: "per_second" },
        happyhorse_video_480p_per_sec: { usd: 0.18, unit: "per_second" },
        happyhorse_video_720p_per_sec: { usd: 0.09, unit: "per_second" },
        happyhorse_video_1080p_per_sec: { usd: 0.24, unit: "per_second" },
      },
    },
  };
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    if (String(input) !== "https://cheap.dev/dev/pricing") throw new Error(`Unexpected request: ${String(input)}`);
    return new Response(JSON.stringify(catalog), { status: 200, headers: { "cache-control": "no-store" } });
  }));
  await featurePricing(true);
});
afterEach(() => vi.unstubAllGlobals());

describe("USD catalog estimates", () => {
  it("estimates image output count in USD and does not call the credit quote endpoint", async () => {
    const n = withPrompt(model("a2e-image", { model_type: "a2e-v3", resolution: "2K", max_images: 3 }));
    await quoteNode(n.id, { silent: true });
    expect(q(n.id)).toBeCloseTo(0.25);
    expect(useStore.getState().runtime[n.id]?.quoteBasis).toContain("$0.25 / use × 1 use");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith("https://cheap.dev/dev/pricing", expect.anything());
  });

  it("uses the catalog's per-second denomination and node duration", async () => {
    const n = withPrompt(model("kling-4.0", { version: "4.0-flash", mode: "text-to-video", resolution: "720p", duration: 5 }));
    await quoteNode(n.id, { silent: true });
    expect(q(n.id)).toBeCloseTo(2.5);
    expect(useStore.getState().runtime[n.id]?.quoteBasis).toContain("$0.50 / second × 5 seconds");
  });

  it("does not require an API token to read the public USD catalog", async () => {
    useStore.getState().set({ apiKeySet: false });
    const n = withPrompt(model("a2e-image", { model_type: "a2e-v3", resolution: "2K" }));
    await quoteNode(n.id, { silent: true });
    expect(q(n.id)).toBeCloseTo(0.25);
    expect(useStore.getState().modal).toBeNull();
  });

  it("shows no estimate rather than falling back to a credit amount when unmatched", async () => {
    const n = withPrompt(model("grok-image", { resolution: "1K" }));
    await quoteNode(n.id, { silent: true });
    expect(q(n.id)).toBeNull();
    expect(useStore.getState().runtime[n.id]?.quoteError).toMatch(/USD catalog price/i);
  });

  it("adds only matched USD estimates in the workflow total", async () => {
    const image = withPrompt(model("a2e-image", { model_type: "a2e-v3", resolution: "2K" }));
    const video = withPrompt(model("kling-4.0", { version: "4.0-flash", mode: "text-to-video", resolution: "720p", duration: 5 }));
    await quoteNode(image.id, { silent: true });
    await quoteNode(video.id, { silent: true });
    model("grok-image");
    expect(totalQuote()).toBeCloseTo(2.75);
  });

  it("re-quotes after an unmatched price error when params switch back to a priced mode", async () => {
    vi.useFakeTimers();
    try {
      const n = withPrompt(model("a2e-image", { model_type: "a2e-v2", resolution: "2K" }));
      await quoteNode(n.id, { silent: true });
      expect(q(n.id)).toBeNull();
      expect(useStore.getState().runtime[n.id]?.quoteError).toBeTruthy();

      useStore.getState().updateParams(n.id, { model_type: "a2e-v3" });
      await vi.advanceTimersByTimeAsync(450);
      await vi.waitFor(() => expect(q(n.id)).toBeCloseTo(0.25));
      expect(useStore.getState().runtime[n.id]?.quoteError).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it("re-quotes a quoted downstream model node when its upstream prompt text changes", async () => {
    vi.useFakeTimers();
    try {
      const n = withPrompt(model("kling-4.0", { version: "4.0-flash", mode: "text-to-video", resolution: "720p" }));
      const promptEdge = useStore.getState().edges.find((e) => e.target === n.id && e.targetHandle === "prompt")!;
      await quoteNode(n.id, { silent: true });
      expect(q(n.id)).toBeCloseTo(5.0);

      useStore.getState().updateData(promptEdge.source, { text: "city street, 15 seconds" });
      await vi.advanceTimersByTimeAsync(450);
      await vi.waitFor(() => expect(q(n.id)).toBeCloseTo(7.5));
    } finally {
      vi.useRealTimers();
    }
  });

  it("repairs blank A2E Image v1 and v2 resolution to 1K so they quote live", async () => {
    const v2 = withPrompt(model("a2e-image", { model_type: "a2e-v2", resolution: "" }));
    await quoteNode(v2.id, { silent: true });
    expect(q(v2.id)).toBeCloseTo(0.1);
    expect(useStore.getState().runtime[v2.id]?.quoteError).toBeUndefined();

    const v1 = withPrompt(model("a2e-image", { model_type: "a2e", resolution: "" }));
    await quoteNode(v1.id, { silent: true });
    expect(q(v1.id)).toBeCloseTo(0.1);
    expect(useStore.getState().runtime[v1.id]?.quoteError).toBeUndefined();
  });

  it("prices A2E Video v1 image-to-video once auto_add_audio is forced off for the API", async () => {
    const vid = model("a2e-video", { model_version: "a2e", gmode: "image-to-video", video_time: 5, auto_add_audio: true });
    useStore.getState().updateData(vid.id, { manual: { image: "https://example.test/start.png" } });
    await quoteNode(vid.id, { silent: true });
    expect(q(vid.id)).toBeCloseTo(0.1);
    expect(useStore.getState().runtime[vid.id]?.quoteBasis).toContain("$0.02 / second × 5 seconds");
  });

  it("classifies missing inputs vs unpriced A2E Video modes instead of generic retry errors", async () => {
    const refEmpty = withPrompt(model("a2e-video", { model_version: "a2e-v2", gmode: "reference-to-video", video_time_sel: "5" }));
    await quoteNode(refEmpty.id, { silent: true });
    expect(useStore.getState().runtime[refEmpty.id]?.quoteStatus).toBe("invalid");

    useStore.getState().updateData(refEmpty.id, { manual: { refImages: "https://example.test/r.png" } });
    await quoteNode(refEmpty.id, { silent: true });
    expect(useStore.getState().runtime[refEmpty.id]?.quoteStatus).toBe("unpriced");
    expect(useStore.getState().runtime[refEmpty.id]?.quoteError).toMatch(/Reference mode/);

    const ext = model("a2e-video", { model_version: "a2e-v2", gmode: "extend-video", video_time_ext: 5 });
    useStore.getState().updateData(ext.id, { manual: { startVideo: "https://example.test/v.mp4" } });
    await quoteNode(ext.id, { silent: true });
    expect(useStore.getState().runtime[ext.id]?.quoteStatus).toBe("unpriced");
    expect(useStore.getState().runtime[ext.id]?.quoteError).toMatch(/Extend mode/);

    const flf = model("a2e-video", { model_version: "a2e-v2", gmode: "first-last-frame", video_time: 5 });
    useStore.getState().updateData(flf.id, { manual: { image: "https://example.test/a.png", endImage: "https://example.test/b.png" } });
    await quoteNode(flf.id, { silent: true });
    expect(useStore.getState().runtime[flf.id]?.quoteStatus).toBe("unpriced");
    expect(useStore.getState().runtime[flf.id]?.quoteError).toMatch(/First \+ Last frame/);
  });

  it("explains Wan 3.0 and Wan 3.0 Prime unpriced intelligent-duration and reference-video states", async () => {
    for (const mdl of ["wan3.0-video", "wan3.0-video-prime"]) {
      const auto = withPrompt(model("wan-3.0", { model: mdl, mode: "text-to-video", resolution: "1080P", auto_duration: true }));
      await quoteNode(auto.id, { silent: true });
      expect(useStore.getState().runtime[auto.id]?.quoteStatus).toBe("unpriced");
      expect(useStore.getState().runtime[auto.id]?.quoteError).toMatch(/Intelligent duration/);

      const refVid = withPrompt(model("wan-3.0", { model: mdl, mode: "reference", resolution: "1080P", duration: "5" }));
      useStore.getState().updateData(refVid.id, { manual: { refVideos: "https://example.test/v.mp4" } });
      await quoteNode(refVid.id, { silent: true });
      expect(useStore.getState().runtime[refVid.id]?.quoteStatus).toBe("unpriced");
      expect(useStore.getState().runtime[refVid.id]?.quoteError).toMatch(/reference videos/);
    }
  });

  it("prices Wan 2.7 text-to-video, image-only reference, and extend video live while keeping video references and edit unpriced", async () => {
    const t2v = withPrompt(model("wan-2.7", { task_type: "text_to_video", resolution: "720p", duration: "5" }));
    await quoteNode(t2v.id, { silent: true });
    expect(q(t2v.id)).toBeCloseTo(0.4);
    expect(useStore.getState().runtime[t2v.id]?.quoteBasis).toContain("$0.08 / second × 5 seconds");

    const imgRef = withPrompt(model("wan-2.7", { task_type: "reference_image", resolution: "720p", duration: "5" }));
    useStore.getState().updateData(imgRef.id, { manual: { refImages: "https://example.test/ref.png" } });
    await quoteNode(imgRef.id, { silent: true });
    expect(q(imgRef.id)).toBeCloseTo(0.4);
    expect(useStore.getState().runtime[imgRef.id]?.quoteBasis).toContain("$0.08 / second × 5 seconds");

    useStore.getState().updateData(imgRef.id, { manual: { refImages: "https://example.test/ref.png", refVideos: "https://example.test/ref.mp4" } });
    await quoteNode(imgRef.id, { silent: true });
    expect(useStore.getState().runtime[imgRef.id]?.quoteStatus).toBe("unpriced");
    expect(useStore.getState().runtime[imgRef.id]?.quoteError).toMatch(/video inputs/);

    const ext = withPrompt(model("wan-2.7", { task_type: "video_extend", resolution: "720p", duration: "10" }));
    useStore.getState().updateData(ext.id, { manual: { clip: "https://example.test/source.mp4" } });
    await quoteNode(ext.id, { silent: true });
    expect(q(ext.id)).toBeCloseTo(0.8);
    expect(useStore.getState().runtime[ext.id]?.quoteBasis).toContain("$0.08 / second × 10 seconds");

    const edit = withPrompt(model("wan-2.7", { task_type: "video_edit", resolution: "720p", duration: "5" }));
    useStore.getState().updateData(edit.id, { manual: { editVideo: "https://example.test/source.mp4" } });
    await quoteNode(edit.id, { silent: true });
    expect(useStore.getState().runtime[edit.id]?.quoteStatus).toBe("unpriced");
    expect(useStore.getState().runtime[edit.id]?.quoteError).toMatch(/video edit mode/);
  });

  it("probes video metadata for HappyWan edit/extend and HappyHorse video-edit and falls back when unreadable", async () => {
    const spy = vi.spyOn(api, "probeDuration").mockImplementation(async (url: string) => {
      if (url === "https://example.test/hw-10s.mp4") return 10;
      if (url === "https://example.test/hh-85s.mp4") return 8.5;
      return 0;
    });

    try {
      const hwEdit = withPrompt(model("happy-wan", { mode: "video-edit", resolution: "1080P" }));
      useStore.getState().updateData(hwEdit.id, { manual: { editVideo: "https://example.test/hw-10s.mp4" } });
      await quoteNode(hwEdit.id, { silent: true });
      expect(q(hwEdit.id)).toBeCloseTo(20);
      expect(useStore.getState().runtime[hwEdit.id]?.quoteBasis).toContain("10s in + 10s out, est. metadata");

      const hwExt = withPrompt(model("happy-wan", { mode: "video-extend", resolution: "1080P", duration: 5 }));
      useStore.getState().updateData(hwExt.id, { manual: { editVideo: "https://example.test/hw-10s.mp4" } });
      await quoteNode(hwExt.id, { silent: true });
      expect(q(hwExt.id)).toBeCloseTo(15);
      expect(useStore.getState().runtime[hwExt.id]?.quoteBasis).toContain("10s in + 5s out, est. metadata");
      // Same positive URL is cached across mode/param changes.
      expect(spy.mock.calls.filter(([u]) => u === "https://example.test/hw-10s.mp4")).toHaveLength(1);

      const hwUnreadable = withPrompt(model("happy-wan", { mode: "video-edit", resolution: "1080P" }));
      useStore.getState().updateData(hwUnreadable.id, { manual: { editVideo: "https://example.test/unreadable.mp4" } });
      await quoteNode(hwUnreadable.id, { silent: true });
      expect(useStore.getState().runtime[hwUnreadable.id]?.quoteStatus).toBe("unpriced");
      expect(useStore.getState().runtime[hwUnreadable.id]?.quoteError).toMatch(/could not read the source video metadata/);

      const hhEdit = withPrompt(model("happyhorse", { mode: "video-edit", resolution: "720P" }));
      useStore.getState().updateData(hhEdit.id, { manual: { editVideo: "https://example.test/hh-85s.mp4" } });
      await quoteNode(hhEdit.id, { silent: true });
      expect(q(hhEdit.id)).toBeCloseTo(0.765);
      expect(useStore.getState().runtime[hhEdit.id]?.quoteBasis).toContain("input video, est. metadata");

      const hhUnreadable = withPrompt(model("happyhorse", { mode: "video-edit", resolution: "720P" }));
      useStore.getState().updateData(hhUnreadable.id, { manual: { editVideo: "https://example.test/hh-fail.mp4" } });
      await quoteNode(hhUnreadable.id, { silent: true });
      expect(useStore.getState().runtime[hhUnreadable.id]?.quoteStatus).toBe("unpriced");
      expect(useStore.getState().runtime[hhUnreadable.id]?.quoteError).toMatch(/could not read the source video metadata/);
    } finally {
      spy.mockRestore();
    }
  });
});
