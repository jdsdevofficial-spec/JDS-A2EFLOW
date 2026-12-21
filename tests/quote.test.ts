import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { quoteAll, quoteNode, totalQuote } from "../src/lib/quote";
import { useStore } from "../src/lib/store";
import * as api from "../src/lib/api";
import { featurePricing } from "../src/lib/api";
import { fresh, makeNode, model, withPrompt } from "./helpers";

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
        kling45_video_480p_per_second: { usd: 0.35, unit: "per_second" },
        kling45_video_1080p_per_second: { usd: 1.25, unit: "per_second" },
        nano_banana_3_1k: { usd: 0.1, unit: "per_use" },
        nano_banana_3_4k: { usd: 0.25, unit: "per_use" },
        actor_swap_per_second_factor: { usd: 0.06, unit: "per_second" },
        actor_swap_v2_per_second_factor: { usd: 0.1, unit: "per_second" },
        head_swap: { usd: 0.1, unit: "per_use" },
        head_swap_video_per_second_factor: { usd: 0.06, unit: "per_second" },
        image2video_base: { usd: 0.02, unit: "per_second" },
        image2video_v2_base: { usd: 0.03, unit: "per_second" },
        wan27_image2video_720p_per_sec: { usd: 0.08, unit: "per_second" },
        happywan_video_480p_per_sec: { usd: 0.25, unit: "per_second" },
        happywan_video_720p_per_sec: { usd: 0.5, unit: "per_second" },
        happywan_video_1080p_per_sec: { usd: 1, unit: "per_second" },
        happyhorse_video_480p_per_sec: { usd: 0.18, unit: "per_second" },
        happyhorse_video_720p_per_sec: { usd: 0.09, unit: "per_second" },
        happyhorse_video_1080p_per_sec: { usd: 0.24, unit: "per_second" },
        seedance2_video_std_720p_per_sec_video: { usd: 0.18, unit: "per_second" },
        seedance25_video_720p_per_sec_video: { usd: 0.2, unit: "per_second" },
        seedance25_flash_video_720p_per_sec_video: { usd: 0.13, unit: "per_second" },
        kling30_motion_control_std_per_second: { usd: 0.11, unit: "per_second" },
        kling26_motion_control_std_per_second: { usd: 0.1, unit: "per_second" },
        kling26_motion_control_pro_per_second: { usd: 0.14, unit: "per_second" },
        wan26_r2v_flash_720p_audio_per_sec: { usd: 0.04, unit: "per_second" },
        wan30_video_480p_per_sec: { usd: 0.04, unit: "per_second" },
        wan30_video_1080p_per_sec: { usd: 0.13, unit: "per_second" },
        wan30_video_prime_1080p_per_sec: { usd: 0.21, unit: "per_second" },
      },
    },
  };
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    if (String(input) !== "https://cheap.dev/dev/pricing") throw new Error(`Unexpected request: ${String(input)}`);
    return new Response(JSON.stringify(catalog), { status: 200, headers: { "cache-control": "no-store" } });
  }));
  await featurePricing(true);
});
afterEach(() => {
  useStore.getState().setApi("", api.A2E_BASE);
  useStore.getState().setApi("sk_test", api.DEFAULT_BASE);
  vi.unstubAllGlobals();
});

describe("USD catalog estimates", () => {
  it("prevents changing the token or gateway while a task is in flight", () => {
    const n = model("a2e-image", { model_type: "a2e-v3", resolution: "2K" });
    useStore.getState().setRuntime(n.id, { status: "processing" });

    expect(useStore.getState().setApi("a2e_test_key", api.A2E_BASE)).toBe(false);
    expect(api.auth.baseUrl).toBe(api.DEFAULT_BASE);
  });

  it("clears stale Cheap.dev estimates when switching the active gateway", () => {
    const n = model("a2e-image", { model_type: "a2e-v3", resolution: "2K" });
    useStore.getState().setRuntime(n.id, { quote: 0.25, quoteBasis: "Cheap.dev catalog · per use" });

    useStore.getState().setApi("a2e_test_key", api.A2E_BASE);

    expect(useStore.getState().runtime[n.id]?.quote).toBeNull();
    expect(useStore.getState().runtime[n.id]?.quoteBasis).toBeUndefined();
    expect(useStore.getState().baseUrl).toBe(api.A2E_BASE);
  });

  it("uses only a matching A2E-published credit rate on the direct gateway", async () => {
    const n = withPrompt(model("a2e-image", { model_type: "zimage", resolution: "2K", max_images: 2 }));
    api.setAuth("a2e_test_key", api.A2E_BASE);
    vi.mocked(fetch).mockClear();

    await quoteNode(n.id, { silent: true });

    expect(q(n.id)).toBe(16);
    expect(useStore.getState().runtime[n.id]?.quoteUnit).toBe("credits");
    expect(useStore.getState().runtime[n.id]?.quoteBasis).toContain("A2E published price");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("uses the published A2E V3 2K credit rate on the direct A2E API", async () => {
    const n = withPrompt(model("a2e-image", { model_type: "a2e-v3", resolution: "2K" }));
    api.setAuth("a2e_test_key", api.A2E_BASE);
    vi.mocked(fetch).mockClear();

    await quoteNode(n.id, { silent: true });

    expect(q(n.id)).toBe(25);
    expect(useStore.getState().runtime[n.id]?.quoteUnit).toBe("credits");
    expect(useStore.getState().runtime[n.id]?.quoteBasis).toContain("A2E published price");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("auto-prices all workflow models without a load-time toast", async () => {
    const n = withPrompt(model("a2e-image", { model_type: "a2e-v3", resolution: "2K" }));
    const before = useStore.getState().toasts.length;
    await quoteAll({ silent: true });
    expect(q(n.id)).toBeGreaterThan(0);
    expect(useStore.getState().toasts).toHaveLength(before);
  });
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

  it("prices Kling 4.5 Preview by the selected 480p/1080p rate", async () => {
    const draft = withPrompt(model("kling-4.5", { mode: "text-to-video", resolution: "480p", duration: 10 }));
    await quoteNode(draft.id, { silent: true });
    expect(q(draft.id)).toBeCloseTo(3.5);
    expect(useStore.getState().runtime[draft.id]?.quoteBasis).toContain("$0.35 / second × 10 seconds");

    const final = withPrompt(model("kling-4.5", { mode: "text-to-video", resolution: "1080p", duration: 4 }));
    await quoteNode(final.id, { silent: true });
    expect(q(final.id)).toBeCloseTo(5);
    expect(useStore.getState().runtime[final.id]?.quoteBasis).toContain("$1.25 / second × 4 seconds");
  });

  it("prices a photo Head Swap from the per-use catalog row", async () => {
    // jsdom cannot probe media metadata, so the target fails the video probe and stays on the
    // per-use key — exactly what a photo target should cost.
    const n = model("headSwap", {});
    const img = makeNode("media", { x: -400, y: 200 }, { media: "image" });
    img.data.items = [{ id: "head", url: "https://example.test/head.jpg", name: "head.jpg", kind: "image" }];
    useStore.getState().addNode(img);
    const tgt = makeNode("media", { x: -400, y: 300 }, { media: "image" });
    tgt.data.items = [{ id: "body", url: "https://example.test/body.jpg", name: "body.jpg", kind: "image" }];
    useStore.getState().addNode(tgt);
    useStore.getState().connect({ source: img.id, target: n.id, targetHandle: "image", sourceHandle: null } as any);
    useStore.getState().connect({ source: tgt.id, target: n.id, targetHandle: "target", sourceHandle: null } as any);
    await quoteNode(n.id, { silent: true });
    expect(q(n.id)).toBeCloseTo(0.1);
    expect(useStore.getState().runtime[n.id]?.quoteBasis).toContain("$0.10 / use × 1 use");
  });

  it("does not require an API token to read the public USD catalog", async () => {
    useStore.getState().set({ apiKeySet: false });
    const n = withPrompt(model("a2e-image", { model_type: "a2e-v3", resolution: "2K" }));
    await quoteNode(n.id, { silent: true });
    expect(q(n.id)).toBeCloseTo(0.25);
    expect(useStore.getState().modal).toBeNull();
  });

  it("shows no estimate rather than falling back to a credit amount when unmatched", async () => {
    // Google Search grounding is a separate catalog charge with no composite row, so the base
    // rate must not be borrowed (Grok Imagine Image, by contrast, prices from its observed charge).
    const n = withPrompt(model("nano-banana", { model: "nano-banana-2", image_size: "2K", google_search: true }));
    await quoteNode(n.id, { silent: true });
    expect(q(n.id)).toBeNull();
    expect(useStore.getState().runtime[n.id]?.quoteError).toMatch(/USD catalog price/i);
  });

  it("prices Nano Banana layer decomposition per requested layer", async () => {
    // Mirrors the live run in the app: 3 layers at 1K charged $0.30 = 3 × nano_banana_3_1k.
    const live = withPrompt(model("nano-banana", { model: "nano-banana-3-layer-decomposition", image_size: "1K", num_layers: "3" }));
    await quoteNode(live.id, { silent: true });
    expect(q(live.id)).toBeCloseTo(0.3);
    expect(useStore.getState().runtime[live.id]?.quoteBasis).toContain("$0.10 / use × 3 uses");

    const bigger = withPrompt(model("nano-banana", { model: "nano-banana-3-layer-decomposition", image_size: "4K", num_layers: "5" }));
    await quoteNode(bigger.id, { silent: true });
    expect(q(bigger.id)).toBeCloseTo(1.25);
    expect(useStore.getState().runtime[bigger.id]?.quoteBasis).toContain("billed per requested layer");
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
    expect(q(refEmpty.id)).toBeCloseTo(0.15);
    expect(useStore.getState().runtime[refEmpty.id]?.quoteBasis).toContain("$0.03 / second × 5 seconds");

    useStore.getState().updateData(refEmpty.id, { manual: { refVideos: "https://example.test/ref.mp4" } });
    await quoteNode(refEmpty.id, { silent: true });
    expect(q(refEmpty.id)).toBeCloseTo(0.15);
    expect(useStore.getState().runtime[refEmpty.id]?.quoteBasis).toContain("$0.03 / second × 5 seconds");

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

  it("ignores legacy auto_duration on Wan 3.0 and keeps duration -1 overrides and unprobed reference videos unpriced", async () => {
    for (const mdl of ["wan3.0-video", "wan3.0-video-prime"]) {
      const legacy = withPrompt(model("wan-3.0", { model: mdl, mode: "text-to-video", resolution: "1080P", auto_duration: true, duration: "5" }));
      await quoteNode(legacy.id, { silent: true });
      expect(q(legacy.id)).toBeCloseTo(mdl === "wan3.0-video-prime" ? 1.05 : 0.65);

      const override = withPrompt(model("wan-3.0", { model: mdl, mode: "text-to-video", resolution: "1080P", duration: "5" }));
      useStore.getState().updateData(override.id, { extra: JSON.stringify({ parameters: { duration: -1 } }) });
      await quoteNode(override.id, { silent: true });
      expect(useStore.getState().runtime[override.id]?.quoteStatus).toBe("unpriced");
      expect(useStore.getState().runtime[override.id]?.quoteError).toMatch(/Intelligent duration/);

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

  it("probes video metadata for Seedance 2.x, Kling 2.6/3.0 motion-control, Wan 2.6 R2V, and Wan 2.7 Reference", async () => {
    const spy = vi.spyOn(api, "probeDuration").mockImplementation(async (url: string) => {
      if (url === "https://example.test/shared-2s.mp4") return 2;
      if (url === "https://example.test/shared-53s.mp4") return 5.3;
      if (url === "https://example.test/shared-12s.mp4") return 12;
      return 0;
    });

    try {
      const s20 = withPrompt(model("seedance-2.0", { mode: "reference", model_version: "standard", resolution: "720p", duration: 5 }));
      useStore.getState().updateData(s20.id, { manual: { refVideos: "https://example.test/shared-2s.mp4" } });
      await quoteNode(s20.id, { silent: true });
      expect(q(s20.id)).toBeCloseTo(1.26);
      expect(useStore.getState().runtime[s20.id]?.quoteBasis).toContain("2s in + 5s out, est. metadata");

      const s25 = withPrompt(model("seedance-2.5", { mode: "reference", model_version: "2.5", resolution: "720p", duration: 5 }));
      useStore.getState().updateData(s25.id, { manual: { refVideos: "https://example.test/shared-2s.mp4" } });
      await quoteNode(s25.id, { silent: true });
      expect(q(s25.id)).toBeCloseTo(1.8);
      expect(useStore.getState().runtime[s25.id]?.quoteBasis).toContain("2s in → 4s min + 5s out, est. metadata");

      const s25f = withPrompt(model("seedance-2.5-flash", { mode: "reference", model_version: "2.5-flash", resolution: "720p", duration: 5 }));
      useStore.getState().updateData(s25f.id, { manual: { refVideos: "https://example.test/shared-2s.mp4" } });
      await quoteNode(s25f.id, { silent: true });
      expect(q(s25f.id)).toBeCloseTo(1.17);
      // Shared URL is probed once across all three Seedance nodes.
      expect(spy.mock.calls.filter(([u]) => u === "https://example.test/shared-2s.mp4")).toHaveLength(1);

      const s25Edit = withPrompt(model("seedance-2.5", { mode: "reference", model_version: "2.5", omni_reference_task_type: "edit", resolution: "720p" }));
      useStore.getState().updateData(s25Edit.id, { manual: { refVideos: "https://example.test/shared-2s.mp4" } });
      await quoteNode(s25Edit.id, { silent: true });
      expect(useStore.getState().runtime[s25Edit.id]?.quoteStatus).toBe("unpriced");
      expect(useStore.getState().runtime[s25Edit.id]?.quoteError).toMatch(/automatic duration \(-1\)/);

      const k30 = withPrompt(model("kling-3.0", { mode: "motion-control", model_version: "standard", quality_mode: "std", sound: false }));
      useStore.getState().updateData(k30.id, { manual: { image: "https://example.test/char.png", video: "https://example.test/shared-53s.mp4" } });
      await quoteNode(k30.id, { silent: true });
      expect(q(k30.id)).toBeCloseTo(0.55);
      expect(useStore.getState().runtime[k30.id]?.quoteBasis).toContain("input 5.3s → 5s billed, est. metadata");

      const k26 = withPrompt(model("kling-2.6", { mode: "motion-control", quality_mode: "std", sound: false }));
      useStore.getState().updateData(k26.id, { manual: { image: "https://example.test/char.png", video: "https://example.test/shared-53s.mp4" } });
      await quoteNode(k26.id, { silent: true });
      expect(q(k26.id)).toBeCloseTo(0.5);

      // Live runs (image-38.png): motion-control sound ON quotes the same rate (no surcharge).
      const k26ProSound = withPrompt(model("kling-2.6", { mode: "motion-control", quality_mode: "pro", sound: true }));
      useStore.getState().updateData(k26ProSound.id, { manual: { image: "https://example.test/char.png", video: "https://example.test/shared-53s.mp4" } });
      await quoteNode(k26ProSound.id, { silent: true });
      expect(q(k26ProSound.id)).toBeCloseTo(0.7);

      const k30StdSound = withPrompt(model("kling-3.0", { mode: "motion-control", model_version: "standard", quality_mode: "std", sound: true }));
      useStore.getState().updateData(k30StdSound.id, { manual: { image: "https://example.test/char.png", video: "https://example.test/shared-53s.mp4" } });
      await quoteNode(k30StdSound.id, { silent: true });
      expect(q(k30StdSound.id)).toBeCloseTo(0.55);

      const w26 = withPrompt(model("wan-2.6-r2v", { model: "wan2.6-r2v-flash", resolution: "720p", duration: "5", audio: true }));
      useStore.getState().updateData(w26.id, { manual: { refs: "https://example.test/shared-12s.mp4" } });
      await quoteNode(w26.id, { silent: true });
      expect(q(w26.id)).toBeCloseTo(0.4);
      expect(useStore.getState().runtime[w26.id]?.quoteBasis).toContain("5s in + 5s out, est. metadata");

      const w27 = withPrompt(model("wan-2.7", { task_type: "reference_image", resolution: "720p", duration: "5" }));
      useStore.getState().updateData(w27.id, { manual: { refVideos: "https://example.test/shared-12s.mp4" } });
      await quoteNode(w27.id, { silent: true });
      expect(q(w27.id)).toBeCloseTo(0.8);
      expect(useStore.getState().runtime[w27.id]?.quoteBasis).toContain("5s in (5s cap) + 5s out, est. metadata");

      const kFail = withPrompt(model("kling-3.0", { mode: "motion-control", model_version: "standard", quality_mode: "std", sound: false }));
      useStore.getState().updateData(kFail.id, { manual: { image: "https://example.test/char.png", video: "https://example.test/fail.mp4" } });
      await quoteNode(kFail.id, { silent: true });
      expect(useStore.getState().runtime[kFail.id]?.quoteStatus).toBe("unpriced");
      expect(useStore.getState().runtime[kFail.id]?.quoteError).toMatch(/could not read the source video metadata/);

      const w30 = withPrompt(model("wan-3.0", { model: "wan3.0-video", mode: "reference", resolution: "480P", duration: "5" }));
      useStore.getState().updateData(w30.id, { manual: { refVideos: "https://example.test/shared-12s.mp4" } });
      await quoteNode(w30.id, { silent: true });
      expect(q(w30.id)).toBeCloseTo(0.4);
      expect(useStore.getState().runtime[w30.id]?.quoteBasis).toContain("5s in (5s cap) + 5s out, est. metadata");

      const w30Short = withPrompt(model("wan-3.0", { model: "wan3.0-video", mode: "reference", resolution: "1080P", duration: "5" }));
      useStore.getState().updateData(w30Short.id, { manual: { refVideos: "https://example.test/shared-2s.mp4" } });
      await quoteNode(w30Short.id, { silent: true });
      expect(q(w30Short.id)).toBeCloseTo(0.91);
      expect(useStore.getState().runtime[w30Short.id]?.quoteBasis).toContain("2s in + 5s out, est. metadata");

      const w30Fail = withPrompt(model("wan-3.0", { model: "wan3.0-video", mode: "reference", resolution: "1080P", duration: "5" }));
      useStore.getState().updateData(w30Fail.id, { manual: { refVideos: "https://example.test/fail.mp4" } });
      await quoteNode(w30Fail.id, { silent: true });
      expect(useStore.getState().runtime[w30Fail.id]?.quoteStatus).toBe("unpriced");
      expect(useStore.getState().runtime[w30Fail.id]?.quoteError).toMatch(/could not read every reference video's metadata/);
    } finally {
      spy.mockRestore();
    }
  });
});
