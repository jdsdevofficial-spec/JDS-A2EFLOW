import { beforeEach, describe, expect, it, vi } from "vitest";

// twinNode kicks the run off through the same lazy engine path requoteSoon uses.
vi.mock("../src/lib/engine", () => ({
  runNodes: vi.fn(async () => {}),
  quoteNode: vi.fn(async () => {}),
}));

import { runNodes } from "../src/lib/engine";
import { fresh, makeNode, model, useStore } from "./helpers";

/**
 * Compare — a wired twin placed below the original, incoming wires copied (the clipboard
 * keeps only wires between copied nodes, so a plain duplicate arrives unplugged). The twin
 * runs; the original keeps its result for side-by-side comparison.
 */

const runMock = () => vi.mocked(runNodes);

beforeEach(() => {
  fresh();
  runMock().mockClear();
});

function wiredOriginal() {
  const orig = model("wan-3.0", { mode: "first-frame" });
  const p = makeNode("prompt", { x: -400, y: 0 });
  p.data.text = "a drone shot over the harbor";
  useStore.getState().addNode(p);
  useStore.getState().connect({ source: p.id, target: orig.id, sourceHandle: "out", targetHandle: "prompt" } as any);
  const frame = makeNode("media", { x: -400, y: 200 }, { media: "image" });
  frame.data.items = [{ id: "f1", url: "https://x.test/f.jpg", name: "f.jpg", preview: "https://x.test/f.jpg" }];
  useStore.getState().addNode(frame);
  useStore.getState().connect({ source: frame.id, target: orig.id, sourceHandle: "out", targetHandle: "firstFrame" } as any);
  return { orig, p, frame };
}

describe("twinNode", () => {
  it("clones the node, rewires every incoming wire, and runs only the twin when the original is done", async () => {
    fresh();
    const { orig, p, frame } = wiredOriginal();
    useStore.getState().setRuntime(orig.id, { status: "done", results: [{ type: "video", url: "https://x.test/v.mp4" }] });

    const cloneId = useStore.getState().twinNode(orig.id)!;
    expect(cloneId).toBeTruthy();

    const st = useStore.getState();
    const clone = st.nodes.find((n) => n.id === cloneId)!;
    expect(clone.type).toBe("model");
    expect(clone.data.modelId).toBe(orig.data.modelId);
    expect(clone.data.params).toEqual(orig.data.params);
    expect(clone.position).toEqual({ x: orig.position.x, y: orig.position.y + 380 });
    // Both incoming wires land on the twin...
    const intoClone = st.edges.filter((e) => e.target === cloneId);
    expect(intoClone.map((e) => `${e.source}->${e.targetHandle}`).sort()).toEqual([`${frame.id}->firstFrame`, `${p.id}->prompt`].sort());
    // ...nothing downstream comes along.
    expect(st.edges.some((e) => e.source === cloneId)).toBe(false);
    // The original keeps its result — that is the point of a compare.
    expect(st.runtime[orig.id]?.status).toBe("done");
    expect(st.runtime[cloneId]).toBeUndefined();

    await vi.waitFor(() => expect(runMock()).toHaveBeenCalled());
    expect(runMock()).toHaveBeenCalledWith([orig.id, cloneId], false, [cloneId]);
  });

  it("runs both when the original has no result yet", async () => {
    fresh();
    const { orig } = wiredOriginal();

    const cloneId = useStore.getState().twinNode(orig.id)!;

    await vi.waitFor(() => expect(runMock()).toHaveBeenCalled());
    expect(runMock()).toHaveBeenCalledWith([orig.id, cloneId], false, [orig.id, cloneId]);
  });

  it("refuses non-model nodes and starts no run", () => {
    fresh();
    const media = makeNode("media", { x: 0, y: 0 }, { media: "image" });
    useStore.getState().addNode(media);

    expect(useStore.getState().twinNode(media.id)).toBeNull();
    expect(runMock()).not.toHaveBeenCalled();
    expect(useStore.getState().nodes).toHaveLength(1);
  });
});
