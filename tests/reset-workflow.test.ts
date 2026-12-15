import { describe, expect, it, beforeEach } from "vitest";

/**
 * "Reset workflow" clears the *media* and keeps the *machine*.
 *
 * The two live in the same places, which is why this is tested rather than assumed: a node's settings
 * are in `params`, and so is a prompt typed into a port's inline box; a media node's colour sits next
 * to its items. A blanket wipe of `data` would take the graph's careful work with it.
 */

const load = async () => {
  const { useStore } = await import("../src/lib/store");
  const S = useStore.getState();
  S.load({
    name: "reset fixture",
    nodes: [
      { id: "t0", type: "prompt", position: { x: 0, y: 0 }, data: { text: "a fox in snow" }, width: 320 },
      { id: "p0", type: "parser", position: { x: 0, y: 300 }, data: { text: "A [one]\nB [two]", parse: { mode: "separator", separator: "[" } }, width: 360 },
      {
        id: "img0", type: "model", position: { x: 400, y: 0 }, width: 340,
        data: {
          modelId: "a2e-image",
          params: { model_type: "a2e-v3", aspect_ratio: "9:16", resolution: "1080P", prompt: "inline prompt text" },
          manual: { image: "https://example.com/pasted.png" },
          title: "Key frame",
          extra: '{"seed":42}',
        },
      },
      { id: "m0", type: "media", position: { x: 0, y: 600 }, data: { media: "image", items: [{ id: "a", url: "https://example.com/a.png" }, { id: "b", url: "https://example.com/b.png" }] }, width: 300 },
      { id: "note0", type: "note", position: { x: 900, y: 0 }, data: { text: "shoot this in 9:16", color: "#fbbf24" } },
      { id: "f0", type: "frame", position: { x: -40, y: -40 }, data: { title: "Act 1", color: "#22d3ee" }, width: 700, height: 400 },
      { id: "pv", type: "preview", position: { x: 1200, y: 0 }, data: {} },
    ],
    edges: [
      { id: "e1", source: "t0", sourceHandle: "out", target: "img0", targetHandle: "prompt" },
      { id: "e2", source: "img0", sourceHandle: "out", target: "pv", targetHandle: "in" },
    ],
    results: { img0: [{ type: "image", url: "https://example.com/result.png" }] },
  } as any, { force: true });
  return useStore;
};

describe("reset workflow", () => {
  beforeEach(async () => {
    await load();
  });

  it("clears prompt and parser text", async () => {
    const { resetWorkflow } = await import("../src/lib/reset");
    const store = await load();
    resetWorkflow();
    const s = store.getState();
    const after = s.nodes;
    expect(after.find((n) => n.id === "t0")!.data.text).toBe("");
    expect(after.find((n) => n.id === "p0")!.data.text).toBe("");
  });

  it("clears every media node's files", async () => {
    const { resetWorkflow } = await import("../src/lib/reset");
    const store = await load();
    resetWorkflow();
    const s = store.getState();
    expect(s.nodes.find((n) => n.id === "m0")!.data.items).toEqual([]);
  });

  it("clears results and pasted URLs", async () => {
    const { resetWorkflow } = await import("../src/lib/reset");
    const store = await load();
    resetWorkflow();
    const s = store.getState();
    expect(s.runtime["img0"]?.results).toBeUndefined();
    expect(s.nodes.find((n) => n.id === "img0")!.data.manual.image).toBe("");
  });

  it("keeps every connection", async () => {
    const { resetWorkflow } = await import("../src/lib/reset");
    const store = await load();
    const before = JSON.parse(JSON.stringify(store.getState().edges));
    resetWorkflow();
    const s = store.getState();
    expect(s.edges).toEqual(before);
    expect(s.edges.length).toBe(2);
  });

  it("keeps node settings", async () => {
    const { resetWorkflow } = await import("../src/lib/reset");
    const store = await load();
    resetWorkflow();
    const s = store.getState();
    const img = s.nodes.find((n) => n.id === "img0")!;
    expect(img.data.params.model_type).toBe("a2e-v3");
    expect(img.data.params.aspect_ratio).toBe("9:16");
    expect(img.data.params.resolution).toBe("1080P");
    expect(img.data.modelId).toBe("a2e-image");
    expect(img.data.title).toBe("Key frame");
    expect(img.data.extra).toBe('{"seed":42}');
    // The parser keeps how it splits; only the paste it split is gone.
    expect(s.nodes.find((n) => n.id === "p0")!.data.parse).toEqual({ mode: "separator", separator: "[" });
  });

  it("keeps notes, group frames, positions, sizes and colours", async () => {
    const { resetWorkflow } = await import("../src/lib/reset");
    const store = await load();
    resetWorkflow();
    const s = store.getState();
    const note = s.nodes.find((n) => n.id === "note0")!;
    expect(note.data.text).toBe("shoot this in 9:16");
    const frame = s.nodes.find((n) => n.id === "f0")!;
    expect(frame.data.title).toBe("Act 1");
    expect(frame.data.color).toBe("#22d3ee");
    expect(frame.width).toBe(700);
    expect(s.nodes.find((n) => n.id === "img0")!.position).toEqual({ x: 400, y: 0 });
    expect(s.nodes.find((n) => n.id === "m0")!.data.media).toBe("image");
  });

  it("keeps the quote, because the quote is a property of the settings", async () => {
    const { useStore } = await import("../src/lib/store");
    useStore.getState().setRuntime("img0", { quote: 24, quoteBasis: "Cheap.dev catalog · per image" });
    const { resetWorkflow } = await import("../src/lib/reset");
    resetWorkflow();
    expect(useStore.getState().runtime["img0"]?.quote).toBe(24);
    expect(useStore.getState().runtime["img0"]?.quoteBasis).toBe("Cheap.dev catalog · per image");
    expect(useStore.getState().runtime["img0"]?.status).toBe("idle");
  });

  it("counts what it is about to clear, and says so", async () => {
    const { resetSize, resetWorkflow, describeReset } = await import("../src/lib/reset");
    const store = await load();
    // 1 prompt + 1 parser + 2 media items + 1 pasted link + 1 result
    expect(resetSize()).toBe(6);
    const summary = resetWorkflow();
    expect(summary).toEqual({ prompts: 1, parsers: 1, media: 2, manualUrls: 1, results: 1 });
    expect(describeReset(summary)).toContain("Connections and settings kept");
    expect(store).toBeTruthy();
  });

  it("is one undo step", async () => {
    const store = await load();
    const { resetWorkflow } = await import("../src/lib/reset");
    expect(store.getState().past.length).toBe(0);
    resetWorkflow();
    // One store write, so one undo entry.
    expect(store.getState().past.length).toBe(1);
    store.getState().undo();
    expect(store.getState().nodes.find((n) => n.id === "t0")!.data.text).toBe("a fox in snow");
  });

  it("undo restores prompts and files but not results, and the copy says so", async () => {
    // History holds nodes and edges, not runtime. Rather than widen undo (which would change what
    // Ctrl Z means everywhere), the dialog states this plainly instead of promising a full restore.
    const store = await load();
    const { resetWorkflow } = await import("../src/lib/reset");
    resetWorkflow();
    store.getState().undo();
    const s = store.getState();
    expect(s.nodes.find((n) => n.id === "t0")!.data.text).toBe("a fox in snow");
    expect(s.nodes.find((n) => n.id === "m0")!.data.items.length).toBe(2);
    expect(s.runtime["img0"]?.results ?? []).toHaveLength(0);

    const { readFileSync } = await import("node:fs");
    const path = await import("node:path");
    const ui = readFileSync(path.resolve(__dirname, "../src/components/Overlays.tsx"), "utf8");
    expect(ui).toContain("comes back only by running that node again");
  });

  it("reports nothing to do when there is nothing to clear", async () => {
    await load();
    const { resetWorkflow, resetSize } = await import("../src/lib/reset");
    resetWorkflow();
    expect(resetSize()).toBe(0);
    expect(resetWorkflow().results).toBe(0);
  });

  it("shows no price after a reset rather than an estimate for something that cannot run", async () => {
    const { useStore } = await import("../src/lib/store");
    const { quoteNode } = await import("../src/lib/quote");
    await load();
    const { resetWorkflow: resetWorkflowForTest } = await import("../src/lib/reset");
    resetWorkflowForTest();
    // Every required port is now empty, so the honest answer is "no estimate": a number for a
    // workflow that cannot be submitted would be invented. This is the existing rule for a
    // half-built node, and a reset is simply the largest case of one.
    const img = useStore.getState().nodes.find((n) => n.id === "img0")!;
    // Quoting needs a key; without one it returns before examining the node at all.
    useStore.getState().set({ apiKeySet: true });
    // Blank the inline prompt too, so nothing at all can be sent.
    useStore.getState().updateParams("img0", { prompt: "" });
    expect(img).toBeTruthy();
    await quoteNode("img0", { silent: true });
    const rt = useStore.getState().runtime["img0"];
    expect(rt?.quote ?? null).toBeNull();
    expect(rt?.quoteError ?? "").toMatch(/prompt/i);
  });
});
