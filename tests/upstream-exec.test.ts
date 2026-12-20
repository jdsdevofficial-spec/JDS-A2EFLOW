import { describe, expect, it, vi, beforeEach } from "vitest";

/**
 * Exercise the REAL exec() path with a stubbed A2E, so the upstream rules are verified by behaviour
 * rather than by grepping the source:
 *
 *   1. a node whose upstream fails, but which already has everything it needs, still runs
 *   2. a node whose required upstream fails does NOT run, and says why
 *   3. one failing sibling does not stop the others in the same layer
 *
 * (The third case is a prompt-node text output, held in node data rather than runtime results.)
 *
 * The original checks were source-text assertions, which passed while the behaviour was still broken:
 * `needsUpstream` read `runtime.results` for every source, but a prompt node has none — so any node
 * fed by a prompt node looked unfed.
 *   1. a node whose upstream fails, but which already has everything it needs, still runs
 *   2. a node whose required upstream fails does NOT run, and says why
 *   3. one failing sibling does not stop the others in the same layer
 */

const submitted: string[] = [];
const submittedCredentials: Array<{ apiKey: string; baseUrl: string } | undefined> = [];
const submittedRequests: Array<{ path: string; method?: string; body?: any; credential?: { apiKey: string; baseUrl: string } }> = [];
let failThese: RegExp[] = [];
let failFirstOnly = false;
let partialOutputMode = false;
let realisticGatewayRouting = false;
let starts = 0;

vi.mock("../src/lib/api", () => {
  const ok = (url: string) => ({ code: 0, data: { task_id: "t" + Math.random().toString(36).slice(2, 8), _url: url } });
  return {
    apiGateway: (baseUrl = "https://cheap.dev") => realisticGatewayRouting && baseUrl.includes("api.a2e.ai") ? "a2e" : "cheapdev",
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
    a2e: vi.fn(async (path: string, opts?: { method?: string; body?: any; credential?: { apiKey: string; baseUrl: string } }) => {
      submitted.push(path);
      submittedCredentials.push(opts?.credential);
      submittedRequests.push({ path, method: opts?.method, body: opts?.body, credential: opts?.credential });
      if (path === "/v1/userImage2Video/a2e-image-video-task") {
        return { code: 0, data: { current_status: "completed", result_url: "https://cdn.a2e.example/generated-video.mp4" } };
      }
      if (path === "/v1/pixverseV7Video/cheap-video-task") {
        return { code: 0, data: { current_status: "completed", result_url: "https://cdn.cheap.example/final-video.mp4" } };
      }
      if (path === "/v1/userImage2Video/start") {
        return { code: 0, data: { _id: "a2e-image-video-task" } };
      }
      if (path === "/v1/pixverseV7Video/start") {
        return { code: 0, data: { _id: "cheap-video-task" } };
      }
      if (partialOutputMode && path.includes("userText2Image/start")) {
        return { code: 0, data: { all_records: [{ _id: "task-good" }, { _id: "task-failed" }] } };
      }
      if (partialOutputMode && path.includes("task-failed")) {
        return { code: 0, data: { current_status: "failed", failed_message: "one output failed" } };
      }
      if (partialOutputMode && path.includes("task-good")) {
        return { code: 0, data: { current_status: "completed", result_image_url: "https://cdn.example/partial.png" } };
      }
      if (failFirstOnly && path.includes("userText2Image/start") && starts++ === 0) {
        throw new Error("stubbed upstream failure");
      }
      if (failThese.some((r) => r.test(path))) throw new Error("stubbed upstream failure");
      if (path.includes("/detail/") || path.match(/\/v1\/[^/]+\/(?!start)/)) {
        return {
          code: 0,
          data: {
            current_status: "completed",
            result_image_url: "https://cdn.example/" + path.replace(/\W/g, "") + ".png",
            result_url: "https://cdn.example/" + path.replace(/\W/g, "") + ".mp4",
          },
        };
      }
      // The start call must answer with a task id under `data`.
      return { code: 0, data: { _id: "task-" + Math.random().toString(36).slice(2, 8) } };
    }),
  };
});

const node = (id: string, modelId: string, y: number, params: Record<string, unknown> = {}) => ({
  id, type: "model", position: { x: 0, y }, data: { modelId, params, manual: {} },
});
const prompt = (id: string, y: number) => ({ id, type: "prompt", position: { x: -300, y }, data: { text: "a small test image" } });
const pe = (pid: string, mid: string) => ({ id: `pe-${mid}`, source: pid, sourceHandle: "out", target: mid, targetHandle: "prompt" });

describe("upstream logic", () => {
  beforeEach(async () => {
    submitted.length = 0;
    submittedCredentials.length = 0;
    submittedRequests.length = 0;
    failThese = [];
    failFirstOnly = false;
    partialOutputMode = false;
    realisticGatewayRouting = false;
    starts = 0;
    const { useStore } = await import("../src/lib/store");
    useStore.getState().set({ apiKeySet: true });
  });

  it("runs a node whose upstream failed, when the port it needs is fed elsewhere", async () => {
    const { useStore } = await import("../src/lib/store");
    const { runNode } = await import("../src/lib/engine");
    useStore.getState().load({
      name: "t",
      nodes: [
        prompt("p1", 0), prompt("p2", 200), prompt("p3", 400),
        node("bad", "a2e-image", 0),        // will fail
        node("good", "a2e-image", 200),     // succeeds
        node("target", "kling-3.0", 400, { mode: "image-to-video" }),
      ] as any,
      edges: [
        pe("p1", "bad"), pe("p2", "good"), pe("p3", "target"),
        { id: "e1", source: "bad", sourceHandle: "out", target: "target", targetHandle: "image" },
        { id: "e2", source: "good", sourceHandle: "out", target: "target", targetHandle: "image" },
      ] as any,
    });
    failFirstOnly = true; // only the first A2E Image start fails
    await runNode("target").catch(() => undefined);
    const rt = useStore.getState().runtime;
    // One upstream failed; the other fed the port the target needs. The target must run.
    expect(rt["bad"]?.status).toBe("error");
    expect(rt["good"]?.status).toBe("done");
    expect(rt["target"]?.status, `target error: ${rt["target"]?.error}`).toBe("done");
  });

  it("refuses when the only upstream it needs failed, and names it", async () => {
    const { useStore } = await import("../src/lib/store");
    const { runNode } = await import("../src/lib/engine");
    useStore.getState().load({
      name: "t",
      nodes: [
        prompt("p1", 0), prompt("p3", 200),
        node("only", "a2e-image", 0),
        node("target", "kling-3.0", 200, { mode: "image-to-video" }),
      ] as any,
      edges: [pe("p1", "only"), pe("p3", "target"),
        { id: "e1", source: "only", sourceHandle: "out", target: "target", targetHandle: "image" }] as any,
    });
    failThese = [/userText2Image\/start/];
    await runNode("target").catch(() => undefined);
    const rt = useStore.getState().runtime;
    // Its only source of a required image failed, so it must not run — and must say so.
    expect(rt["only"]?.status).toBe("error");
    expect(rt["target"]?.status).toBe("error");
    expect(rt["target"]?.error).toContain("upstream");
  });

  it("submits and polls a model node with its assigned API key profile", async () => {
    const { useStore } = await import("../src/lib/store");
    const { saveKeyProfile, clearKeyProfiles } = await import("../src/lib/keyProfiles");
    const { runNode } = await import("../src/lib/engine");
    Object.assign(globalThis.window as any, { localStorage: globalThis.localStorage, sessionStorage: globalThis.sessionStorage });
    clearKeyProfiles();
    const profile = saveKeyProfile({ id: "node-profile", name: "Node account", baseUrl: "https://api.a2e.ai", apiKey: "node-secret" });
    useStore.getState().set({ apiKeySet: false });
    useStore.getState().load({
      name: "profile run",
      nodes: [{ ...node("profile-node", "a2e-image", 0, { prompt: "test" }), data: { ...node("profile-node", "a2e-image", 0, { prompt: "test" }).data, apiKeyProfileId: profile.id } }] as any,
      edges: [] as any,
    });
    await runNode("profile-node");
    expect(useStore.getState().runtime["profile-node"]?.status).toBe("done");
    expect(submittedCredentials.some((credential) => credential?.apiKey === "node-secret" && credential.baseUrl === "https://api.a2e.ai")).toBe(true);
    expect(JSON.stringify(useStore.getState().exportWf())).not.toContain("node-secret");
    expect(JSON.stringify(useStore.getState().exportWf())).toContain(profile.id);
    clearKeyProfiles();
  });

  it("hands a public image through A2E video into a Cheap.dev video-reference request", async () => {
    const { useStore } = await import("../src/lib/store");
    const { saveKeyProfile, clearKeyProfiles } = await import("../src/lib/keyProfiles");
    const { runNode } = await import("../src/lib/engine");
    Object.assign(globalThis.window as any, { localStorage: globalThis.localStorage, sessionStorage: globalThis.sessionStorage });
    clearKeyProfiles();
    const a2eProfile = saveKeyProfile({ id: "a2e-chain", name: "A2E account", baseUrl: "https://api.a2e.ai", apiKey: "a2e-secret" });
    const cheapProfile = saveKeyProfile({ id: "cheap-chain", name: "Cheap.dev account", baseUrl: "https://cheap.dev", apiKey: "cheap-secret" });
    realisticGatewayRouting = true;
    useStore.getState().set({ apiKeySet: false });
    useStore.getState().load({
      name: "fal image → A2E video → Cheap.dev video reference",
      nodes: [
        { id: "fal-image", type: "media", position: { x: 0, y: 0 }, data: { media: "image", items: [{ id: "fal-output", url: "https://v3.fal.media/files/generated-image.png" }] } },
        prompt("reference-prompt", 200),
        { ...node("a2e-video", "a2e-video", 0, { gmode: "image-to-video", video_time: 5 }), data: { ...node("a2e-video", "a2e-video", 0, { gmode: "image-to-video", video_time: 5 }).data, apiKeyProfileId: a2eProfile.id } },
        { ...node("cheap-video", "pixverse-v7", 200, { mode: "reference-to-video", duration: 5 }), data: { ...node("cheap-video", "pixverse-v7", 200, { mode: "reference-to-video", duration: 5 }).data, apiKeyProfileId: cheapProfile.id } },
      ] as any,
      edges: [
        { id: "fal-to-a2e", source: "fal-image", sourceHandle: "out", target: "a2e-video", targetHandle: "image" },
        pe("reference-prompt", "cheap-video"),
        { id: "a2e-to-cheap", source: "a2e-video", sourceHandle: "out", target: "cheap-video", targetHandle: "refVideos" },
      ] as any,
    });

    await runNode("cheap-video");

    const runtime = useStore.getState().runtime;
    expect(runtime["a2e-video"]?.status, `A2E error: ${runtime["a2e-video"]?.error}`).toBe("done");
    expect(runtime["a2e-video"]?.results?.[0]).toMatchObject({ type: "video", url: "https://cdn.a2e.example/generated-video.mp4" });
    expect(runtime["cheap-video"]?.status, `Cheap.dev error: ${runtime["cheap-video"]?.error}`).toBe("done");
    const a2eSubmit = submittedRequests.find((request) => request.path === "/v1/userImage2Video/start");
    const cheapSubmit = submittedRequests.find((request) => request.path === "/v1/pixverseV7Video/start");
    expect(a2eSubmit?.body).toMatchObject({ image_url: "https://v3.fal.media/files/generated-image.png", generation_mode: "image-to-video" });
    expect(cheapSubmit?.body).toMatchObject({ mode: "reference-to-video", reference_video_urls: ["https://cdn.a2e.example/generated-video.mp4"] });
    expect(a2eSubmit?.credential).toMatchObject({ apiKey: "a2e-secret", baseUrl: "https://api.a2e.ai" });
    expect(cheapSubmit?.credential).toMatchObject({ apiKey: "cheap-secret", baseUrl: "https://cheap.dev" });
    clearKeyProfiles();
  });

  it("keeps successful siblings and exposes partial-output failures", async () => {
    const { useStore } = await import("../src/lib/store");
    const { runNodes } = await import("../src/lib/engine");
    useStore.getState().load({
      name: "partial outputs",
      nodes: [prompt("p", 0), node("partial", "a2e-image", 100, { prompt: "test" })] as any,
      edges: [pe("p", "partial")] as any,
    });
    partialOutputMode = true;

    await runNodes(["partial"], false, ["partial"]);

    const runtime = useStore.getState().runtime.partial;
    expect(runtime?.status).toBe("done");
    expect(runtime?.results?.map((result) => result.url)).toEqual(["https://cdn.example/partial.png"]);
    expect(runtime?.failedOutputs).toEqual(["one output failed"]);
    expect(runtime?.totalOutputs).toBe(2);
    expect(useStore.getState().runSnapshots.at(-1)).toMatchObject({
      status: "partial",
      outcomes: { partial: { status: "done", failedOutputs: ["one output failed"], totalOutputs: 2 } },
    });
  });

  it("still succeeds when nothing fails", async () => {
    const { useStore } = await import("../src/lib/store");
    const { runNode } = await import("../src/lib/engine");
    useStore.getState().load({
      name: "t",
      nodes: [prompt("p1", 0), prompt("p3", 200), node("a", "a2e-image", 0), node("target", "kling-3.0", 200, { mode: "image-to-video" })] as any,
      edges: [pe("p1", "a"), pe("p3", "target"),
        { id: "e1", source: "a", sourceHandle: "out", target: "target", targetHandle: "image" }] as any,
    });
    await runNode("target").catch(() => undefined);
    const rt = useStore.getState().runtime;
    expect(rt["a"]?.status, `a error: ${rt["a"]?.error}`).toBe("done");
    expect(rt["target"]?.status, `target error: ${rt["target"]?.error}`).toBe("done");
  });
});
