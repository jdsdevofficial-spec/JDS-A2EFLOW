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
let failThese: RegExp[] = [];
let failFirstOnly = false;
let starts = 0;

vi.mock("../src/lib/api", () => {
  const ok = (url: string) => ({ code: 0, data: { task_id: "t" + Math.random().toString(36).slice(2, 8), _url: url } });
  return {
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
    a2e: vi.fn(async (path: string) => {
      submitted.push(path);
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
    failThese = [];
    failFirstOnly = false;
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
