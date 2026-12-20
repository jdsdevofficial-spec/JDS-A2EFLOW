import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The /demo canvas runs simulated, and its preset stays locked in place.
 *
 * The bypass that started all this: anyone with an A2E key could use the whole
 * paid product free from /demo. Now every run entry on the demo route resolves
 * to a simulation — real timings, sample outputs from the site's own showcase
 * media, zero requests — and the same graph runs for real everywhere else. The
 * preset chain is tagged `demoLocked`: on /demo it cannot be moved, deleted or
 * unwired, while the visitor's own nodes are free. The gate is route-derived,
 * so the single-file build (no /demo route) keeps running as sold.
 */

const posted: string[] = [];
let seq = 0;

vi.mock("../src/lib/api", () => ({
  apiGateway: () => "cheapdev",
  DEFAULT_BASE: "https://cheap.dev",
  probeDuration: async () => 5,
  probeImage: async () => ({ w: 1024, h: 1024 }),
  probeAudioSeconds: async () => 5,
  featurePricing: async () => ({ prices: {} }),
  quote: async () => ({ coins: 25 }),
  uploadFile: vi.fn(async () => "https://cdn.test/upload.png"),
  a2e: vi.fn(async (path: string, init?: any) => {
    if (init?.method === "POST") {
      posted.push(path);
      seq++;
      return { code: 0, data: { _id: `task${seq}`, current_status: "processing" } };
    }
    return { code: 0, data: { _id: "task", current_status: "completed", result_image_url: `https://cdn.test/img-${seq}.png`, coins: 25 } };
  }),
  A2EError: class extends Error { status = 0; },
  TaskFailed: class extends Error {},
  guessType: () => "image",
  looksLikeMedia: () => true,
  sleep: async () => undefined,
  setAuth: vi.fn(),
  auth: { apiKey: "sk", baseUrl: "https://api.test" },
}));

const graph = async () => {
  const { useStore } = await import("../src/lib/store");
  useStore.getState().set({ apiKeySet: true, runtime: {} } as any);
  useStore.getState().load({
    name: "t",
    nodes: [
      { id: "p", type: "parser", position: { x: 0, y: 0 }, data: { text: "[a fox in snow]", parse: { mode: "separator", separator: "[", bracketBlocks: true } } },
      { id: "a", type: "model", position: { x: 300, y: 0 }, data: { modelId: "a2e-image", params: {}, manual: {} } },
      { id: "b", type: "model", position: { x: 600, y: 0 }, data: { modelId: "a2e-image", params: {}, manual: {} } },
      { id: "v", type: "model", position: { x: 900, y: 0 }, data: { modelId: "a2e-video", params: {}, manual: {} } },
    ],
    edges: [
      { id: "e1", source: "p", sourceHandle: "out-0", target: "a", targetHandle: "prompt" },
      { id: "e2", source: "p", sourceHandle: "out-0", target: "b", targetHandle: "prompt" },
      { id: "e3", source: "a", sourceHandle: "out", target: "b", targetHandle: "images" },
    ],
  } as any, { force: true });
  return useStore;
};

/** The preset demo: two locked nodes wired together, plus one free visitor node. */
const lockedGraph = async () => {
  const { useStore } = await import("../src/lib/store");
  useStore.getState().set({ apiKeySet: true, runtime: {} } as any);
  useStore.getState().load({
    name: "locked",
    nodes: [
      { id: "x", type: "model", position: { x: 0, y: 0 }, data: { modelId: "a2e-image", params: {}, manual: {}, demoLocked: true } },
      { id: "y", type: "model", position: { x: 400, y: 0 }, data: { modelId: "a2e-image", params: {}, manual: {}, demoLocked: true } },
      { id: "u", type: "model", position: { x: 0, y: 300 }, data: { modelId: "a2e-image", params: {}, manual: {} } },
    ],
    edges: [
      { id: "exy", source: "x", sourceHandle: "out", target: "y", targetHandle: "images" },
      { id: "euy", source: "u", sourceHandle: "out", target: "y", targetHandle: "images" },
    ],
  } as any, { force: true });
  return useStore;
};

// Stubbed AFTER the store is imported: the store's module init registers
// window listeners when a window exists, so the stub must not be visible yet.
const at = (path: string) => vi.stubGlobal("window", { location: { pathname: path } });

beforeEach(() => {
  posted.length = 0;
  seq = 0;
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("/demo runs are simulated — zero A2E calls, sample outputs", () => {
  it("every run entry on /demo simulates: no requests, statuses land, outputs appear", async () => {
    const useStore = await graph();
    at("/demo");
    const { setSimSpeed } = await import("../src/lib/demoRun");
    setSimSpeed(0);
    const { runNode, runAll, runNodes, rerunNode, rerunFrom, resumeRun } = await import("../src/lib/engine");

    await runNode("b"); // upstream a first, then b — same shape as the real entry
    let rt = useStore.getState().runtime;
    expect(rt.a?.status).toBe("done");
    expect(rt.b?.status).toBe("done");
    expect(rt.b?.results?.[0]?.type).toBe("image");
    expect(rt.b?.results?.[0]?.url).toBe("/showcase/sample-1.jpg");

    await runAll(); // includes the video node
    rt = useStore.getState().runtime;
    expect(rt.v?.status).toBe("done");
    expect(rt.v?.results?.[0]?.type).toBe("video");
    expect(rt.v?.results?.[0]?.url).toBe("/showcase/sample-clip.mp4");

    await runNodes(["a"]);
    await rerunNode("b");
    await rerunFrom("a");
    expect(await resumeRun("b")).toBe(true); // nothing is really in flight — simulate and report success
    expect(posted.length).toBe(0);
    setSimSpeed(1);
  });

  it("uploads are still blocked in the demo — no key, no files, no spend", async () => {
    await graph();
    at("/demo");
    const api = await import("../src/lib/api");
    const { addFiles } = await import("../src/lib/media");
    await addFiles("a", [new File(["x"], "a.png", { type: "image/png" })] as any);
    expect(api.uploadFile).not.toHaveBeenCalled();
  });

  it("the gate is the route — the same runs work everywhere else", async () => {
    await graph();
    at("/");
    const { runNode } = await import("../src/lib/engine");
    await runNode("b");
    expect(posted.length).toBe(2); // a, then b — exactly like the normal path
  });
});

describe("the preset demo is locked in place on /demo", () => {
  it("locked nodes cannot be moved or deleted; the visitor's own nodes are free", async () => {
    const useStore = await lockedGraph();
    at("/demo");
    const S = () => useStore.getState();

    S().moveNodes(["x"], 100, 100);
    expect(S().nodes.find((n) => n.id === "x")!.position).toEqual({ x: 0, y: 0 });

    S().onNodesChange([{ id: "x", type: "position", position: { x: 999, y: 999 }, dragging: true } as any]);
    expect(S().nodes.find((n) => n.id === "x")!.position).toEqual({ x: 0, y: 0 });

    S().deleteNode("x");
    expect(S().nodes.some((n) => n.id === "x")).toBe(true);

    S().onNodesChange([{ id: "x", type: "select", selected: true } as any]);
    S().deleteSelected();
    expect(S().nodes.some((n) => n.id === "x")).toBe(true);

    // the visitor's node is fully free
    S().moveNodes(["u"], 50, 50);
    expect(S().nodes.find((n) => n.id === "u")!.position).toEqual({ x: 50, y: 350 });
    S().deleteNode("u");
    expect(S().nodes.some((n) => n.id === "u")).toBe(false);
  });

  it("the preset's own wiring survives; edges to the visitor's nodes are free", async () => {
    const useStore = await lockedGraph();
    at("/demo");
    const S = () => useStore.getState();

    S().deleteEdge("exy"); // x ↔ y are both locked — the preset stays whole
    expect(S().edges.some((e) => e.id === "exy")).toBe(true);

    S().deleteEdge("euy"); // visitor → preset is the visitor's edge
    expect(S().edges.some((e) => e.id === "euy")).toBe(false);

    S().onEdgesChange([{ id: "exy", type: "select", selected: true } as any]);
    S().deleteSelected();
    expect(S().edges.some((e) => e.id === "exy")).toBe(true);
  });

  it("the lock is a demo-only lock — the same nodes are free everywhere else", async () => {
    const useStore = await lockedGraph();
    at("/");
    const S = () => useStore.getState();
    S().moveNodes(["x"], 100, 100);
    expect(S().nodes.find((n) => n.id === "x")!.position).toEqual({ x: 100, y: 100 });
    S().deleteNode("x");
    expect(S().nodes.some((n) => n.id === "x")).toBe(false);
  });
});
