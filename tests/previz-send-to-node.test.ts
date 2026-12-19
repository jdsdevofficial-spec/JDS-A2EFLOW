import { describe, expect, it } from "vitest";
import { fresh, makeNode, model, useStore } from "./helpers";
import { previzSendTargets } from "../src/lib/store";

/**
 * Capture → Node: the previz camera frame lands on a chosen model node — media node wired into
 * its picture input, blocking description wired into its prompt port — in one click.
 */

const FRAME = "data:image/jpeg;base64,AAAA";

function send(targetId: string, prompt = "low angle push in, 24mm") {
  return useStore.getState().sendPrevizCaptureToNode({ dataUrl: FRAME, label: "Cam 3 Low angle", prompt, targetId });
}

function fillSeatByPaste(targetId: string) {
  useStore.setState({
    nodes: useStore.getState().nodes.map((n) =>
      n.id === targetId
        ? { ...n, data: { ...n.data, manual: { ...(n.data.manual ?? {}), firstFrame: "https://x.test/frame.jpg" } } }
        : n,
    ),
  });
}

describe("previzSendTargets", () => {
  it("offers a model node whose picture input is free", () => {
    fresh();
    const m = model("wan-3.0", { mode: "first-frame" });
    const got = previzSendTargets(useStore.getState().nodes, useStore.getState().edges);
    expect(got.map((n) => n.id)).toEqual([m.id]);
  });

  it("skips a node whose picture port is hidden by its params, and non-model nodes", () => {
    fresh();
    model("wan-3.0", { mode: "text-to-video" }); // firstFrame only shows in frame modes
    const p = makeNode("prompt", { x: 0, y: 0 });
    useStore.getState().addNode(p);
    expect(previzSendTargets(useStore.getState().nodes, useStore.getState().edges)).toEqual([]);
  });

  it("drops a node once a pasted link fills the seat", () => {
    fresh();
    const m = model("wan-3.0", { mode: "first-frame" });
    fillSeatByPaste(m.id);
    expect(previzSendTargets(useStore.getState().nodes, useStore.getState().edges)).toEqual([]);
  });
});

describe("sendPrevizCaptureToNode", () => {
  it("drops the frame as a media node wired into the picture port, with the blocking prompt", () => {
    fresh();
    const m = model("wan-3.0", { mode: "first-frame" });
    const before = useStore.getState().nodes.length;
    const mediaId = send(m.id);
    expect(mediaId).toBeTruthy();
    const st = useStore.getState();
    expect(st.nodes.length).toBe(before + 2); // media + prompt
    const media = st.nodes.find((n) => n.id === mediaId)!;
    expect(media.type).toBe("media");
    expect(media.data.label).toBe("Previz · Cam 3 Low angle");
    expect((media.data.items as { url: string }[])[0].url).toBe(FRAME);
    const mediaEdge = st.edges.find((e) => e.source === mediaId && e.target === m.id);
    expect(mediaEdge?.targetHandle).toBe("firstFrame");
    const promptNode = st.nodes.find((n) => n.type === "prompt" && n.data.label === "Blocking · Cam 3 Low angle")!;
    expect(promptNode).toBeTruthy();
    const promptEdge = st.edges.find((e) => e.source === promptNode.id && e.target === m.id);
    expect(promptEdge?.targetHandle).toBe("prompt");
    // The frame counts toward the port's min — the node is runnable, not dangling.
    expect(st.edges.filter((e) => e.target === m.id && e.targetHandle === "firstFrame").length).toBe(1);
  });

  it("keeps a prompt the user already wired and still sends the frame", () => {
    fresh();
    const m = model("wan-3.0", { mode: "first-frame" });
    const p = makeNode("prompt", { x: -300, y: 0 });
    p.data.text = "existing prompt";
    useStore.getState().addNode(p);
    useStore.getState().connect({ source: p.id, target: m.id, targetHandle: "prompt", sourceHandle: null } as any);
    const promptWires = () => useStore.getState().edges.filter((e) => e.target === m.id && e.targetHandle === "prompt").length;
    const before = promptWires();
    expect(before).toBe(1);
    const mediaId = send(m.id);
    expect(mediaId).toBeTruthy();
    const st = useStore.getState();
    // A prompt input holds one connected source: the user's wire stays, ours is not stacked on top.
    expect(promptWires()).toBe(before);
    expect(st.edges.some((e) => e.source === mediaId && e.target === m.id)).toBe(true);
    // No orphan Prompt node either — nothing was created that nothing points at.
    expect(st.nodes.some((n) => n.type === "prompt" && n.data.label === "Blocking · Cam 3 Low angle")).toBe(false);
  });

  it("refuses when the seat is filled by a pasted link, adding nothing", () => {
    fresh();
    const m = model("wan-3.0", { mode: "first-frame" });
    fillSeatByPaste(m.id);
    const before = { nodes: useStore.getState().nodes.length, edges: useStore.getState().edges.length };
    expect(send(m.id)).toBeNull();
    expect(useStore.getState().nodes.length).toBe(before.nodes);
    expect(useStore.getState().edges.length).toBe(before.edges);
  });

  it("returns null for an unknown target", () => {
    fresh();
    model("wan-3.0", { mode: "first-frame" });
    expect(send("nope")).toBeNull();
  });

  it("sends the frame even when the prompt is empty — image only, no orphan nodes", () => {
    fresh();
    const m = model("wan-3.0", { mode: "first-frame" });
    const mediaId = send(m.id, "   ");
    expect(mediaId).toBeTruthy();
    const st = useStore.getState();
    expect(st.nodes.filter((n) => n.type === "prompt" && n.data.label?.startsWith("Blocking")).length).toBe(0);
    expect(st.edges.some((e) => e.source === mediaId && e.target === m.id)).toBe(true);
  });
});
