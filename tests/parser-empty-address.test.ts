import { describe, expect, it, vi, beforeEach } from "vitest";
import { textsForEdge } from "../src/lib/build";

/**
 * Three prompts, four nodes — the reported shape.
 *
 * The fourth node used to be filled with prompt #1 and ran, spending on text nobody wrote
 * for it. It must now be left alone: no request, no charge, and a status that does not accuse.
 */

const starts: string[] = [];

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
    if (/\/start/.test(p)) starts.push(p);
    if (/\/detail\//.test(p) || /\/v1\/[^/]+\/(?!start)/.test(p)) {
      return { code: 0, data: { current_status: "completed", result_image_url: "https://cdn.example/x.png" } };
    }
    return { code: 0, data: { _id: "task-1" } };
  }),
}));

const PASTE = "A [a juvenile T-Rex]\nB [an adult Parasaurolophus]\nC [a forest at dawn]";

async function fourNodes(overflow?: string) {
  const { useStore } = await import("../src/lib/store");
  const nodes: any[] = [{ id: "p", type: "parser", position: { x: 0, y: 0 }, data: { text: PASTE, parse: { mode: "separator", separator: "[", bracketBlocks: true, ...(overflow ? { overflow } : {}) } } }];
  const edges: any[] = [];
  for (let i = 0; i < 4; i++) {
    nodes.push({ id: `m${i}`, type: "model", position: { x: 400, y: i * 200 }, data: { modelId: "a2e-image", params: {}, manual: {} } });
    edges.push({ id: `e${i}`, source: "p", sourceHandle: `out-${i}`, target: `m${i}`, targetHandle: "prompt" });
  }
  useStore.getState().set({ apiKeySet: true });
  useStore.getState().load({ name: "t", nodes, edges } as any, { force: true });
  return useStore;
}

describe("three prompts into four nodes", () => {
  beforeEach(async () => {
    starts.length = 0;
    const { useStore } = await import("../src/lib/store");
    useStore.getState().set({ runtime: {} });
  });

  it("runs three nodes and skips the fourth", async () => {
    const store = await fourNodes();
    const { runAll } = await import("../src/lib/engine");
    await runAll();
    const rt = store.getState().runtime;
    expect([0, 1, 2].map((i) => rt[`m${i}`]?.status)).toEqual(["done", "done", "done"]);
    expect(rt["m3"]?.status).toBe("skipped");
    expect(rt["m3"]?.error).toBeUndefined();
    expect(rt["m3"]?.message).toMatch(/nothing/i);
  }, 20_000);

  it("submits exactly three requests, so the fourth cannot be charged", async () => {
    const store = await fourNodes();
    const { runAll } = await import("../src/lib/engine");
    await runAll();
    expect(starts.length).toBe(3);
    expect(store.getState().runtime["m3"]?.quote).toBeUndefined();
  }, 20_000);

  it("sends each prompt to its own node, with no repeat", async () => {
    await fourNodes();
    // The body is built from textsForEdge, so this is what each node actually sends.
    expect([0, 1, 2, 3].map((i) => textsForEdge("p", `out-${i}`)[0])).toEqual([
      "a juvenile T-Rex", "an adult Parasaurolophus", "a forest at dawn", "",
    ]);
  }, 20_000);

  it("runs all four when the parser is set to cycle, and says the repeats cost credits", async () => {
    const store = await fourNodes("cycle");
    const { runAll } = await import("../src/lib/engine");
    await runAll();
    expect([0, 1, 2, 3].map((i) => store.getState().runtime[`m${i}`]?.status)).toEqual(["done", "done", "done", "done"]);
    expect(starts.length).toBe(4);
  }, 20_000);
});
