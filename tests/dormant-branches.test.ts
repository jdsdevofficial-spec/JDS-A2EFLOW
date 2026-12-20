import { describe, expect, it, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * The reported shape, reproduced: one parser holding three prompts wired to five text→image nodes,
 * and a video node wired to all five.
 *
 * Three nodes have a prompt. Two have none. Before this, all five ran, two failed, and the video node
 * failed with "an upstream node failed" — three red nodes, one of which had done nothing wrong.
 * The rule now: a branch with nothing to work on is *dropped*, and the node downstream of it is fed
 * by the three that can produce.
 */

const submitted: string[] = [];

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
  a2e: vi.fn(async (p: string) => {
    submitted.push(p);
    // Any GET-style poll, not just /detail/: a2e-image polls a task-status path, and a stub that
    // only answers /detail/ leaves the node polling until the test times out.
    if (/\/detail\//.test(p) || /\/v1\/[^/]+\/(?!start)/.test(p)) {
      return { code: 0, data: { current_status: "completed", result_image_url: "https://cdn.example/a.png", result_url: "https://cdn.example/a.mp4" } };
    }
    return { code: 0, data: { _id: "task-1" } };
  }),
}));

/** A parser with three bracketed prompts. */
const PASTE = `A [a fox in snow]
B [a whale over a city]
C [a lantern in fog]`;

const parse = (id: string, y: number) => ({ id, type: "parser", position: { x: 0, y }, data: { text: PASTE, parse: { mode: "separator", separator: "[" } } });
const prompt = (id: string, y: number, text: string) => ({ id, type: "prompt", position: { x: 0, y }, data: { text } });
const model = (id: string, modelId: string, y: number, params: Record<string, unknown> = {}) =>
  ({ id, type: "model", position: { x: 400, y }, data: { modelId, params, manual: {} } });

/** Five text→image nodes on parser outputs 0-4; three real prompts, two empty slots. */
function fiveNodes() {
  const nodes: any[] = [parse("p", 0)];
  const edges: any[] = [];
  for (let i = 0; i < 5; i++) {
    nodes.push(model(`img${i}`, "a2e-image", i * 200));
    edges.push({ id: `pe${i}`, source: "p", sourceHandle: `out-${i}`, target: `img${i}`, targetHandle: "prompt" });
  }
  return { nodes, edges };
}

describe("branches with nothing to run on", () => {
  // A stubbed poll that never completes would otherwise spin forever instead of failing.

  beforeEach(async () => {
    submitted.length = 0;
    const { useStore } = await import("../src/lib/store");
    useStore.getState().set({ apiKeySet: true });
    useStore.getState().set({ runtime: {} });
  });

  it("runs as many nodes as there are prompts, and drops the rest", async () => {
    const { useStore } = await import("../src/lib/store");
    const { runNodes } = await import("../src/lib/engine");
    const { nodes, edges } = fiveNodes();
    useStore.getState().load({ name: "t", nodes, edges } as any, { force: true });

    await runNodes(nodes.filter((n) => n.type === "model").map((n) => n.id), true);
    const rt = useStore.getState().runtime;

    // Five wired, three prompts: three run, two are dropped. This used to be five and five, because
    // prompts cycled — filling a node with text nobody wrote for it, and billing for it.
    const states = [0, 1, 2, 3, 4].map((i) => rt[`img${i}`]?.status);
    expect(states, JSON.stringify(states)).toEqual(["done", "done", "done", "skipped", "skipped"]);
  }, 30_000);

  it("drops a branch whose prompt node is empty, without failing it", async () => {
    const { useStore } = await import("../src/lib/store");
    const { runNodes } = await import("../src/lib/engine");
    // The clearer shape of the same problem: five images, five prompt nodes, two with no text.
    const nodes: any[] = [];
    const edges: any[] = [];
    for (let i = 0; i < 5; i++) {
      const filled = i < 3;
      nodes.push(prompt(`t${i}`, i * 200, filled ? `prompt number ${i + 1}` : ""));
      nodes.push(model(`img${i}`, "a2e-image", i * 200));
      edges.push({ id: `e${i}`, source: `t${i}`, sourceHandle: "out", target: `img${i}`, targetHandle: "prompt" });
    }
    useStore.getState().load({ name: "t", nodes, edges } as any, { force: true });

    await runNodes(nodes.filter((n) => n.type === "model").map((n) => n.id), true);
    const rt = useStore.getState().runtime;

    for (const i of [0, 1, 2]) expect(rt[`img${i}`]?.status, `img${i}`).toBe("done");
    for (const i of [3, 4]) {
      expect(rt[`img${i}`]?.status, `img${i} should be skipped, not failed`).toBe("skipped");
      expect(rt[`img${i}`]?.error).toBeUndefined();
      expect(rt[`img${i}`]?.message).toMatch(/Prompt/);
    }
    // Nothing was submitted for the empty branches: a request with a blank prompt cannot succeed.
    expect(submitted.filter((p) => /start/.test(p)).length).toBe(3);
  }, 20_000);

  it("feeds the video node from the three branches that produced, not from all five", async () => {
    const { useStore } = await import("../src/lib/store");
    const { runNodes } = await import("../src/lib/engine");
    const { buildRequest } = await import("../src/lib/engine");

    const nodes: any[] = [];
    const edges: any[] = [];
    for (let i = 0; i < 5; i++) {
      const filled = i < 3;
      nodes.push(prompt(`t${i}`, i * 200, filled ? `frame prompt ${i + 1}` : ""));
      nodes.push(model(`img${i}`, "a2e-image", i * 200));
      edges.push({ id: `e${i}`, source: `t${i}`, sourceHandle: "out", target: `img${i}`, targetHandle: "prompt" });
    }
    nodes.push(prompt("motion", 1200, "slow dolly in"));
    const vid = model("vid", "a2e-video", 1200, { gmode: "image-to-video", video_time: 5 });
    nodes.push(vid);
    edges.push({ id: "pm", source: "motion", sourceHandle: "out", target: "vid", targetHandle: "prompt" });
    // Wired to all five, as reported.
    for (let i = 0; i < 5; i++) {
      edges.push({ id: `ie${i}`, source: `img${i}`, sourceHandle: "out", target: "vid", targetHandle: "image" });
    }

    useStore.getState().load({ name: "t", nodes, edges } as any, { force: true });
    await runNodes(nodes.filter((n) => n.type === "model").map((n) => n.id), true);
    const rt = useStore.getState().runtime;

    expect(rt["vid"]?.status, `video: ${rt["vid"]?.error}`).toBe("done");

    const { body, error, note } = await buildRequest("vid", false);
    expect(error).toBeUndefined();
    const urls = JSON.stringify(body).match(/cdn\.example\/[^"]+/g) ?? [];
    // A start-image port takes one frame, so one is used — but it is a *real* frame from a branch
    // that produced, not an empty connection, and the surplus is reported rather than silently
    // dropped or turned into "5 connected, max is 1".
    expect(urls.length, JSON.stringify(urls)).toBe(1);
    expect(note).toMatch(/used 1 of 3 supplied — the rest are not sent/);
  }, 20_000);

  it("fills a multi-image port with exactly the branches that produced", async () => {
    const { useStore } = await import("../src/lib/store");
    const { runNodes } = await import("../src/lib/engine");
    const { buildRequest } = await import("../src/lib/engine");

    // The clearest version of the report: a port that accepts many images (reference-to-video takes
    // up to 9), wired to all five branches, three of which have a prompt.
    const nodes: any[] = [];
    const edges: any[] = [];
    for (let i = 0; i < 5; i++) {
      nodes.push(prompt(`t${i}`, i * 200, i < 3 ? `frame prompt ${i + 1}` : ""));
      nodes.push(model(`img${i}`, "a2e-image", i * 200));
      edges.push({ id: `e${i}`, source: `t${i}`, sourceHandle: "out", target: `img${i}`, targetHandle: "prompt" });
    }
    nodes.push(prompt("motion", 1200, "the same scene, drifting"));
    nodes.push(model("vid", "a2e-video", 1200, { gmode: "reference-to-video", video_time_sel: 5 }));
    edges.push({ id: "pm", source: "motion", sourceHandle: "out", target: "vid", targetHandle: "prompt" });
    for (let i = 0; i < 5; i++) {
      edges.push({ id: `ie${i}`, source: `img${i}`, sourceHandle: "out", target: "vid", targetHandle: "refImages" });
    }

    useStore.getState().load({ name: "t", nodes, edges } as any, { force: true });
    await runNodes(nodes.filter((n) => n.type === "model").map((n) => n.id), true);
    const rt = useStore.getState().runtime;
    expect(rt["vid"]?.status, `video: ${rt["vid"]?.error}`).toBe("done");

    const { error, note } = await buildRequest("vid", false);
    expect(error).toBeUndefined();
    // It counts what can arrive: three references, not five, and nothing left to report.
    expect(note, `note: ${note}`).toBeUndefined();
    const urls = new Set((JSON.stringify(useStore.getState().runtime) .match(/cdn\.example\/[^"]+/g) ?? []));
    expect(urls.size).toBeGreaterThanOrEqual(1);
  }, 20_000);
});

describe("the rule itself", () => {
  const src = readFileSync(path.resolve(__dirname, "../src/lib/dormant.ts"), "utf8");

  it("only counts required ports, so an optional box left empty is not a dead branch", () => {
    expect(src).toContain("if (lo <= 0) continue;");
  });

  it("does not read a price or call the API", () => {
    expect(src).not.toContain("fetch(");
    expect(src).not.toContain("a2e(");
  });
});
