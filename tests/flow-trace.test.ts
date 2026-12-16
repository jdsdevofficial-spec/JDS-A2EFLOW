import { describe, expect, it, beforeEach } from "vitest";
import { edgeIsLive, hasRun, liveEdges, nodeFaded, nodeInRun } from "../src/lib/flowTrace";

/**
 * While a run is happening, the canvas should show the wires that are carrying something and let the
 * rest recede.
 *
 * The rule must not be a second opinion. If the trace and the engine disagree, the canvas either
 * promises a path that never ran or hides one that did — and the user has no way to tell which is
 * lying. So every case here is checked against what the engine would do.
 */

const parse = (id: string, y: number, text = "A [one]\nB [two]\nC [three]") =>
  ({ id, type: "parser", position: { x: 0, y }, data: { text, parse: { mode: "separator", separator: "[", bracketBlocks: true } } });
const prompt = (id: string, y: number, text: string) => ({ id, type: "prompt", position: { x: 0, y }, data: { text } });
const model = (id: string, modelId: string, y: number, params: Record<string, unknown> = {}) =>
  ({ id, type: "model", position: { x: 400, y }, data: { modelId, params, manual: {} } });
const media = (id: string, y: number, urls: string[]) =>
  ({ id, type: "media", position: { x: 0, y }, data: { media: "image", items: urls.map((u, i) => ({ id: `${id}-${i}`, url: u })) } });
const edge = (id: string, s: string, sh: string | null, t: string, th: string) => ({ id, source: s, sourceHandle: sh, target: t, targetHandle: th });

const state = async (nodes: any[], edges: any[], runtime: Record<string, any> = {}) => {
  const { useStore } = await import("../src/lib/store");
  useStore.getState().load({ name: "t", nodes, edges } as any, { force: true });
  for (const [id, r] of Object.entries(runtime)) useStore.getState().setRuntime(id, r);
  return { nodes: useStore.getState().nodes, edges: useStore.getState().edges, runtime: useStore.getState().runtime };
};

describe("which wires are live", () => {
  beforeEach(async () => {
    const { useStore } = await import("../src/lib/store");
    useStore.getState().set({ runtime: {} });
  });

  it("drops the wire from a prompt address past the last prompt", async () => {
    const s = await state(
      [parse("p", 0), model("m0", "a2e-image", 0), model("m3", "a2e-image", 300)],
      [edge("e0", "p", "out-0", "m0", "prompt"), edge("e3", "p", "out-3", "m3", "prompt")],
    );
    const live = liveEdges(s);
    expect(live.has("e0")).toBe(true);
    expect(live.has("e3")).toBe(false); // three prompts, this address is the fourth
  });

  it("keeps the wire from an address that does have a prompt", async () => {
    const s = await state(
      [parse("p", 0), model("m2", "a2e-image", 0)],
      [edge("e2", "p", "out-2", "m2", "prompt")],
    );
    expect(liveEdges(s).has("e2")).toBe(true);
  });

  it("drops a wire from a node the run skipped", async () => {
    // m0 is image-to-video with a prompt but no start frame: a required port nothing reaches, so the
    // engine skips it. Nothing can come out of it, so its outgoing wire is dead whatever the target.
    const s = await state(
      [prompt("t0", 0, "a fox"), model("m0", "a2e-video", 0, { gmode: "image-to-video", video_time: 5 }), model("vid", "a2e-video", 200, { gmode: "image-to-video", video_time: 5 })],
      [edge("e1", "t0", "out", "m0", "prompt"), edge("e2", "m0", "out", "vid", "image")],
      { m0: { status: "skipped", message: "Skipped — Start image is required but nothing reaches it." } },
    );
    const live = liveEdges(s);
    expect(live.has("e1")).toBe(true);   // the prompt is real text, so that wire is fine
    expect(live.has("e2")).toBe(false);  // but nothing came out of m0
  });

  it("drops a wire from an empty prompt node, because it carries no text", async () => {
    const s = await state(
      [prompt("t0", 0, "   "), model("m0", "a2e-image", 0)],
      [edge("e1", "t0", "out", "m0", "prompt")],
    );
    expect(liveEdges(s).has("e1")).toBe(false);
  });

  it("drops every wire into an image port from a prompt-only branch", async () => {
    const s = await state(
      [prompt("t0", 0, "a fox"), model("vid", "a2e-video", 100, { gmode: "image-to-video", video_time: 5 })],
      [edge("bad", "t0", "out", "vid", "image")],
    );
    expect(liveEdges(s).has("bad")).toBe(false);
  });

  it("keeps a wire into a port that has not been fed yet, as live-but-idle", async () => {
    const s = await state(
      [prompt("t0", 0, "a fox"), model("m0", "a2e-image", 0), model("vid", "a2e-video", 200, { gmode: "image-to-video", video_time: 5 })],
      [edge("e1", "t0", "out", "m0", "prompt"), edge("e2", "m0", "out", "vid", "image")],
    );
    // Nothing has run: the wire is usable and must not be hidden before it gets its chance.
    expect(liveEdges(s).has("e2")).toBe(true);
  });

  it("drops a media node's wire when the node holds no files", async () => {
    const s = await state(
      [media("files", 0, []), model("vid", "a2e-video", 200, { gmode: "image-to-video", video_time: 5 })],
      [edge("e", "files", "out", "vid", "image")],
    );
    expect(liveEdges(s).has("e")).toBe(false);
  });

  it("keeps a media node's wire when it holds a file", async () => {
    const s = await state(
      [media("files", 0, ["https://cdn.example/a.png"]), model("vid", "a2e-video", 200, { gmode: "image-to-video", video_time: 5 })],
      [edge("e", "files", "out", "vid", "image")],
    );
    expect(liveEdges(s).has("e")).toBe(true);
  });
});

describe("when to trace at all", () => {
  it("does not trace an idle canvas, so no wire is dimmed before a run", async () => {
    expect(hasRun({})).toBe(false);
    expect(hasRun({ a: { status: "idle" } })).toBe(false);
    expect(hasRun({ a: { status: "idle", quote: 20 } })).toBe(false);
  });

  it("traces once anything has run, is running, or was skipped", () => {
    expect(hasRun({ a: { status: "done" } })).toBe(true);
    expect(hasRun({ a: { status: "processing" } })).toBe(true);
    expect(hasRun({ a: { status: "skipped" } })).toBe(true);
    expect(hasRun({ a: { status: "error" } })).toBe(true);
  });

  it("counts a skipped node as part of the run for fading purposes, and an untouched one not", () => {
    expect(nodeInRun({ status: "skipped" })).toBe(true);
    expect(nodeInRun({ status: "done" })).toBe(true);
    expect(nodeInRun(undefined)).toBe(false);
  });

  it("keeps errored nodes opaque even when their edge was not marked touched", () => {
    expect(nodeFaded({ status: "error" }, false)).toBe(false);
    expect(nodeFaded({ status: "done" }, false)).toBe(false);
    expect(nodeFaded({ status: "idle" }, true)).toBe(false);
    expect(nodeFaded(undefined, false)).toBe(true);
    expect(nodeFaded({ status: "idle" }, false)).toBe(true);
  });
});

describe("agreement with the engine", () => {
  beforeEach(async () => {
    const { useStore } = await import("../src/lib/store");
    useStore.getState().set({ runtime: {} });
  });

  it("a wire the trace calls dead is one the engine sends nothing along", async () => {
    // Three prompts, four nodes. The fourth node is skipped; its prompt wire must be dead in both.
    const s = await state(
      [parse("p", 0), ...[0, 1, 2, 3].map((i) => model(`m${i}`, "a2e-image", i * 150))],
      [0, 1, 2, 3].map((i) => edge(`e${i}`, "p", `out-${i}`, `m${i}`, "prompt")),
    );
    const live = liveEdges(s);
    const { textsForEdge } = await import("../src/lib/build");
    for (const i of [0, 1, 2, 3]) {
      const carries = textsForEdge("p", `out-${i}`).some((t) => t.trim());
      expect(live.has(`e${i}`), `edge ${i}`).toBe(carries);
    }
    expect(edgeIsLive(s.edges.find((e) => e.id === "e3")!, s)).toBe(false);
  });
});
