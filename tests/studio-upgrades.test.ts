import { beforeEach, describe, expect, it } from "vitest";
import type { Edge } from "@xyflow/react";
import { compatibleModels, planEdgeRemap, transferParams } from "../src/lib/modelSwitch";
import { optimizeRoutes } from "../src/lib/routeOptimizer";
import { auditWorkflow } from "../src/lib/audit";
import { buildEdlJson, buildFfmpegConcat, collectStoryboardClips, formatSrt, srtTimestamp } from "../src/lib/storyboard";
import { planLocalizationFanout } from "../src/lib/localize";
import { resolveProviderChain } from "../src/lib/providers";
import { MCP_TOOLS, runMcpTool } from "../src/lib/mcp/tools";
import { TEMPLATES } from "../src/lib/templates";
import { getDef } from "../src/lib/registry";
import type { PriceTable } from "../src/lib/api";
import type { FlowNode, RuntimeState } from "../src/lib/types";
import { fresh, makeNode, useStore } from "./helpers";

const MOCK_TABLE: PriceTable = {
  version: "test",
  fetchedAt: Date.now(),
  expiresAt: Date.now() + 60_000,
  usdPrices: {
    image2video_base: 0.02,
    image2video_v2_base: 0.03,
    kling30_i2v_std_per_second: 0.07,
    seedance25_i2v_720p_per_second: 0.3,
    wan26_i2v_720p_per_second: 0.08,
    nano_banana: 0.04,
    text2image_zimage: 0.02,
  },
  units: {
    image2video_base: "per_second",
    image2video_v2_base: "per_second",
    kling30_i2v_std_per_second: "per_second",
    seedance25_i2v_720p_per_second: "per_second",
    wan26_i2v_720p_per_second: "per_second",
    nano_banana: "per_image",
    text2image_zimage: "per_image",
  },
  multipliers: {},
};

describe("modelSwitch & takes", () => {
  beforeEach(() => fresh());

  it("transfers shared params and promotes compatible edges across video models", () => {
    const fromDef = getDef("seedance-2.5")!;
    const toDef = getDef("wan-3.0")!;
    const transferred = transferParams(fromDef, { mode: "reference", duration: 5, aspect_ratio: "9:16" }, toDef);
    expect(Number(transferred.duration)).toBe(5);

    const edges: Edge[] = [
      { id: "e1", source: "imgs", target: "v1", targetHandle: "refImages" },
      { id: "e2", source: "p", target: "v1", targetHandle: "prompt" },
    ];
    const plan = planEdgeRemap(edges, "v1", fromDef, { mode: "reference" }, toDef, { mode: "first-frame" });
    expect(plan.keep.some((e) => e.id === "e2")).toBe(true);
    expect(plan.drop.length).toBeLessThanOrEqual(1);

    const node = makeNode("model", { x: 0, y: 0 }, { modelId: "seedance-2.5" });
    const cands = compatibleModels(node, edges, 1.5, MOCK_TABLE);
    expect(cands.length).toBeGreaterThan(2);
    expect(cands.some((c) => c.group === "direct" || c.group === "remap")).toBe(true);
  });

  it("switches a node model via store with undo support and edge preservation", () => {
    const prompt = makeNode("prompt", { x: 0, y: 0 });
    const vid = makeNode("model", { x: 400, y: 0 }, { modelId: "a2e-video" });
    vid.data.params = { ...vid.data.params, gmode: "image-to-video", video_time: 5 };
    const edge: Edge = { id: "ep", source: prompt.id, sourceHandle: "out", target: vid.id, targetHandle: "prompt" };
    useStore.setState({ nodes: [prompt, vid], edges: [edge] });

    expect(useStore.getState().switchNodeModel(vid.id, "kling-3.0")).toBe(true);
    expect(useStore.getState().nodes.find((n) => n.id === vid.id)?.data.modelId).toBe("kling-3.0");
    expect(useStore.getState().edges.length).toBe(1);

    useStore.getState().undo();
    expect(useStore.getState().nodes.find((n) => n.id === vid.id)?.data.modelId).toBe("a2e-video");
  });

  it("activates, stars, and deletes non-destructive takes", () => {
    const vid = makeNode("model", { x: 0, y: 0 }, { modelId: "a2e-video" });
    useStore.setState({
      nodes: [vid],
      edges: [],
      runtime: {
        [vid.id]: {
          status: "done",
          results: [{ type: "video", url: "https://cdn.test/v2.mp4" }],
          activeTakeId: "t2",
          takes: [
            { id: "t1", createdAt: 100, modelId: "a2e-video", modelName: "A2E Video", params: {}, results: [{ type: "video", url: "https://cdn.test/v1.mp4" }] },
            { id: "t2", createdAt: 200, modelId: "kling-3.0", modelName: "Kling 3.0", params: {}, results: [{ type: "video", url: "https://cdn.test/v2.mp4" }] },
          ],
        },
      },
    });
    useStore.getState().activateTake(vid.id, "t1");
    expect(useStore.getState().runtime[vid.id].results?.[0].url).toBe("https://cdn.test/v1.mp4");
    useStore.getState().toggleStarTake(vid.id, "t1");
    expect(useStore.getState().runtime[vid.id].takes?.[0].starred).toBe(true);
    useStore.getState().deleteTake(vid.id, "t2");
    expect(useStore.getState().runtime[vid.id].takes?.length).toBe(1);
  });
});

describe("routeOptimizer & audit", () => {
  beforeEach(() => fresh());

  it("computes cheaper budget swaps and flags budget caps", () => {
    const p = makeNode("prompt", { x: 0, y: 0 });
    const v = makeNode("model", { x: 400, y: 0 }, { modelId: "seedance-2.5" });
    v.data.params = { ...v.data.params, mode: "image-to-video", resolution: "720p", duration: 5 };
    const e: Edge = { id: "e1", source: p.id, target: v.id, targetHandle: "prompt" };
    const rt: Record<string, RuntimeState> = { [v.id]: { status: "idle", quote: 1.5 } };

    const plan = optimizeRoutes([p, v], [e], rt, "budget", { table: MOCK_TABLE, maxBudgetUsd: 1.0 });
    expect(plan.beforeUsd).toBe(1.5);
    expect(plan.afterUsd).toBeLessThan(plan.beforeUsd);
    expect(plan.savingsPct).toBeGreaterThan(0);
    expect(plan.withinBudget).toBe(true);

    useStore.setState({ nodes: [p, v], edges: [e], runtime: rt });
    expect(useStore.getState().applyRoutePlan(plan)).toBe(1);
  });

  it("audits unknown models, missing required inputs, local blobs, and aspect mismatches", () => {
    const img = makeNode("model", { x: 0, y: 0 }, { modelId: "nano-banana" });
    img.data.params = { ...img.data.params, aspect_ratio: "9:16" };
    const vid = makeNode("model", { x: 400, y: 0 }, { modelId: "seedance-2.5" });
    vid.data.params = { ...vid.data.params, mode: "image-to-video", aspect_ratio: "16:9", duration: 5, resolution: "720p" };
    const unknown = { id: "bad", type: "model", position: { x: 0, y: 400 }, data: { modelId: "nope-model" } } as FlowNode;
    const localMedia = makeNode("media", { x: -300, y: 0 }, { media: "image" });
    localMedia.data.items = [{ id: "m1", url: "blob:local/123", name: "local.png", local: true }];
    const edges: Edge[] = [
      { id: "e1", source: img.id, target: vid.id, targetHandle: "image" },
      { id: "e2", source: localMedia.id, target: img.id, targetHandle: "images" },
    ];
    const report = auditWorkflow([img, vid, unknown, localMedia], edges, {}, MOCK_TABLE);
    const codes = new Set(report.items.map((i) => i.code));
    expect(codes.has("unknown_model")).toBe(true);
    expect(codes.has("missing_input")).toBe(true);
    expect(codes.has("aspect_mismatch")).toBe(true);
    expect(codes.has("local_blob")).toBe(true);
    expect(report.ok).toBe(false);
  });
});

describe("storyboard, localize, entity vault, providers, mcp & templates", () => {
  beforeEach(() => fresh());

  it("builds storyboard clips, SRT subtitles, FFmpeg concat, and EDL JSON", () => {
    const v1 = makeNode("model", { x: 0, y: 0 }, { modelId: "a2e-video" });
    v1.data.title = "Shot 1";
    v1.data.params = { ...v1.data.params, prompt: "Rainy neon alley", video_time: 5 };
    const v2 = makeNode("model", { x: 400, y: 0 }, { modelId: "kling-3.0" });
    v2.data.title = "Shot 2";
    v2.data.params = { ...v2.data.params, prompt: "Slow zoom out", duration: 6 };
    const rt: Record<string, RuntimeState> = {
      [v1.id]: { status: "done", results: [{ type: "video", url: "https://cdn.test/1.mp4" }] },
      [v2.id]: { status: "done", results: [{ type: "video", url: "https://cdn.test/2.mp4" }] },
    };
    const clips = collectStoryboardClips([v1, v2], [], rt);
    expect(clips.length).toBe(2);
    expect(srtTimestamp(65.25)).toBe("00:01:05,250");
    const srt = formatSrt(clips);
    expect(srt).toContain("00:00:00,000 --> 00:00:05,000");
    expect(srt).toContain("00:00:05,000 --> 00:00:11,000");
    expect(buildFfmpegConcat(clips)).toContain("shot-01.mp4");
    expect(JSON.parse(buildEdlJson(clips)).totalDurationSec).toBe(11);
    const trimmed = [{ ...clips[0], sourceInSec: 2, durationSec: 3 }];
    expect(buildFfmpegConcat(trimmed)).toContain("inpoint 2.00");
    expect(buildFfmpegConcat(trimmed)).toContain("outpoint 5.00");
    const edl = JSON.parse(buildEdlJson(trimmed, "Trim test", [{ id: "music-1", url: "https://cdn.test/music.mp3", label: "Music", startSec: 1.5, gain: 0.7 }]));
    expect(edl.clips[0]).toMatchObject({ sourceInSec: 2, sourceOutSec: 5, durationSec: 3 });
    expect(edl.audioTracks[0]).toMatchObject({ label: "Music", startSec: 1.5, gain: 0.7 });
  });

  it("fans out localized variants inside a frame and mounts entities to frame members", () => {
    let i = 0;
    const src = makeNode("model", { x: 0, y: 0 }, { modelId: "tts" });
    src.data.params = { ...src.data.params, prompt: "Hello world!" };
    const fan = planLocalizationFanout(src, ["en", "ja", "tl"], () => `loc-${++i}`);
    expect(fan.nodes.length).toBe(3);
    expect(fan.frame.type).toBe("frame");
    expect(fan.nodes[1].data.params.country).toBe("ja");
    expect(fan.nodes[2].data.params.country).toBe("tl");

    const frame = makeNode("frame", { x: 0, y: 0 });
    frame.width = 900;
    frame.height = 600;
    const cast = makeNode("character", { x: 40, y: 80 });
    const shot = makeNode("model", { x: 420, y: 80 }, { modelId: "wan-2.6" });
    useStore.setState({ nodes: [frame, cast, shot], edges: [] });
    expect(useStore.getState().mountEntityToFrame(cast.id, frame.id)).toBe(1);
    expect(useStore.getState().edges.length).toBe(1);
  });

  it("exposes 12 cost-gated MCP tools and builds all 13 templates cleanly", () => {
    expect(MCP_TOOLS.length).toBe(12);
    expect(resolveProviderChain("fal")[0].id).toBe("fal");
    const models = runMcpTool("flow_list_models", { kind: "video" }) as any[];
    expect(models.length).toBeGreaterThan(5);

    const v = makeNode("model", { x: 0, y: 0 }, { modelId: "a2e-video" });
    v.data.params = { ...v.data.params, gmode: "image-to-video", video_time: 5, prompt: "Test shot" };
    const approval = runMcpTool("flow_request_run_approval", { nodes: [v], edges: [], maxBudgetUsd: 5, priceTable: MOCK_TABLE }) as any;
    expect(approval.requiresHumanApproval).toBe(true);
    expect(approval.withinBudget).toBe(true);

    expect(TEMPLATES.length).toBe(13);
    for (const t of TEMPLATES) {
      const wf = t.build();
      expect(wf.name).toBeTruthy();
      expect(Array.isArray(wf.nodes)).toBe(true);
      expect(Array.isArray(wf.edges)).toBe(true);
    }
  });
});
