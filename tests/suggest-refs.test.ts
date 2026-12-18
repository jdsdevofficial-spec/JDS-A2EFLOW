import { describe, expect, it } from "vitest";
import { fresh, makeNode, model, useStore } from "./helpers";

/**
 * Auto-fill picture inputs — the deterministic tier of ViMax's reference selector:
 * character profiles first, then the most recent finished image results, then still image
 * sets, capped by the port and filtered by the same connection rules the menu enforces.
 */

const PORT = "images"; // grok-image: Input images, max 5, always visible

function addImageResult(nodeId: string, finishedAt: number) {
  useStore.getState().setRuntime(nodeId, { status: "done", finishedAt, results: [{ type: "image", url: `https://x.test/${nodeId}.jpg` }] });
}

function wiredSources(targetId: string, portId = PORT): string[] {
  return useStore
    .getState()
    .edges.filter((e) => e.target === targetId && e.targetHandle === portId)
    .map((e) => e.source);
}

describe("suggestRefs", () => {
  it("wires character profiles first, then finished image results, then image sets", () => {
    fresh();
    const target = model("grok-image");
    const media = makeNode("media", { x: 100, y: 0 }, { media: "image" });
    useStore.getState().addNode(media);
    const done = model("nano-banana");
    addImageResult(done.id, 500);
    const profile = makeNode("character", { x: 200, y: 0 });
    useStore.getState().addNode(profile);

    const wired = useStore.getState().suggestRefs({ targetId: target.id, portId: PORT });

    expect(wired).toBe(3);
    expect(wiredSources(target.id)).toEqual([profile.id, done.id, media.id]);
    expect(useStore.getState().toast).toBeDefined();
  });

  it("prefers the most recent finished result within the same rank", () => {
    fresh();
    const target = model("grok-image");
    const older = model("nano-banana");
    const newer = model("flux");
    addImageResult(older.id, 100);
    addImageResult(newer.id, 900);

    expect(useStore.getState().suggestRefs({ targetId: target.id, portId: PORT })).toBe(2);
    expect(wiredSources(target.id)).toEqual([newer.id, older.id]);
  });

  it("stops at the port's capacity instead of overfilling", () => {
    fresh();
    const target = model("grok-image"); // Input images max 5
    for (let i = 0; i < 7; i++) {
      const n = makeNode("media", { x: i * 40, y: 0 }, { media: "image" });
      useStore.getState().addNode(n);
    }

    expect(useStore.getState().suggestRefs({ targetId: target.id, portId: PORT })).toBe(5);
    expect(wiredSources(target.id)).toHaveLength(5);
  });

  it("never auto-wires unrun models, previews, or prompts as references", () => {
    fresh();
    const target = model("grok-image");
    model("flux"); // image model, but never ran — a promise, not a reference
    const preview = { id: "pv", type: "preview", position: { x: 0, y: 0 }, data: {} } as any;
    useStore.getState().addNode(preview);
    const prompt = makeNode("prompt", { x: 0, y: 40 });
    useStore.getState().addNode(prompt);

    expect(useStore.getState().suggestRefs({ targetId: target.id, portId: PORT })).toBe(0);
    expect(wiredSources(target.id)).toEqual([]);
  });

  it("refuses a text input — auto-fill is for picture ports", () => {
    fresh();
    const wan = model("wan-3.0");
    const media = makeNode("media", { x: 0, y: 0 }, { media: "image" });
    useStore.getState().addNode(media);

    expect(useStore.getState().suggestRefs({ targetId: wan.id, portId: "prompt" })).toBe(0);
    expect(useStore.getState().edges).toHaveLength(0);
  });

  it("wires what is missing, then reports nothing left on a second pass", () => {
    fresh();
    const target = model("grok-image");
    const media = makeNode("media", { x: 0, y: 0 }, { media: "image" });
    useStore.getState().addNode(media);

    expect(useStore.getState().suggestRefs({ targetId: target.id, portId: PORT })).toBe(1);
    expect(useStore.getState().suggestRefs({ targetId: target.id, portId: PORT })).toBe(0);
    expect(wiredSources(target.id)).toEqual([media.id]);
  });

  it("keeps existing wires — only unconnected sources are added", () => {
    fresh();
    const target = model("grok-image");
    const a = makeNode("media", { x: 0, y: 0 }, { media: "image" });
    const b = makeNode("media", { x: 40, y: 0 }, { media: "image" });
    useStore.getState().addNode(a);
    useStore.getState().addNode(b);
    useStore.getState().connect({ source: a.id, target: target.id, sourceHandle: "out", targetHandle: PORT } as any);

    expect(useStore.getState().suggestRefs({ targetId: target.id, portId: PORT })).toBe(1);
    expect(wiredSources(target.id)).toEqual([a.id, b.id]);
  });
});
