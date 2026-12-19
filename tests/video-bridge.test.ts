import { beforeEach, describe, expect, it, vi } from "vitest";

// The frame grab needs a real <video> + <canvas>; every test drives the wiring around it.
vi.mock("../src/lib/frameGrab", () => ({
  grabVideoFrame: vi.fn(async () => "data:image/jpeg;base64,FRAME"),
}));

import { grabVideoFrame } from "../src/lib/frameGrab";
import { continueBridgeAfterRun, imageSeatTargets, previzSendTargets } from "../src/lib/store";
import { fresh, makeNode, model, useStore } from "./helpers";

/**
 * ViMax continuity for A2E Flow: a rendered video's last frame becomes the next shot's first
 * frame — sent directly ("Frame → node") or carried by a short bridge clip that auto-wires its
 * own ending into a stashed target when it renders.
 */

const VIDEO_URL = "https://cheap.dev/out/clip.mp4";

function giveVideoResult(nodeId: string, url = VIDEO_URL) {
  useStore.getState().setRuntime(nodeId, { status: "done", results: [{ type: "video", url }] });
}

function fillSeatByPaste(targetId: string) {
  useStore.setState({
    nodes: useStore.getState().nodes.map((n) =>
      n.id === targetId
        ? { ...n, data: { ...n.data, manual: { ...(n.data.manual ?? {}), firstFrame: "https://x.test/frame.jpg" } } }
          : n
    ),
  });
}

const grabMock = () => vi.mocked(grabVideoFrame);

beforeEach(() => {
  fresh();
  grabMock().mockClear();
  grabMock().mockResolvedValue("data:image/jpeg;base64,FRAME");
});

describe("imageSeatTargets", () => {
  it("is the one target list every frame action shares", () => {
    expect(imageSeatTargets).toBe(previzSendTargets);
    const m = model("wan-3.0", { mode: "first-frame" });
    expect(imageSeatTargets(useStore.getState().nodes, useStore.getState().edges).map((n) => n.id)).toEqual([m.id]);
  });
});

describe("sendVideoLastFrameToNode", () => {
  it("grabs the last frame of a rendered video and wires it into the target's picture port", async () => {
    fresh();
    const src = model("wan-3.0"); // finished text→video
    giveVideoResult(src.id);
    const target = model("wan-3.0", { mode: "first-frame" });
    const before = useStore.getState().nodes.length;

    const mediaId = await useStore.getState().sendVideoLastFrameToNode({ sourceId: src.id, targetId: target.id });

    expect(grabMock()).toHaveBeenCalledWith(VIDEO_URL, "end");
    expect(mediaId).toBeTruthy();
    const st = useStore.getState();
    expect(st.nodes).toHaveLength(before + 1);
    const media = st.nodes.find((n) => n.id === mediaId)!;
    expect(media.type).toBe("media");
    expect(String(media.data.label)).toMatch(/^Last frame · /);
    expect((media.data.items as any[])[0].url).toBe("data:image/jpeg;base64,FRAME");
    expect(st.edges.some((e) => e.source === mediaId && e.target === target.id && e.targetHandle === "firstFrame")).toBe(true);
  });

  it("bridges from a video media node too (no run history needed)", async () => {
    fresh();
    const clip = makeNode("media", { x: 0, y: 0 }, { media: "video" });
    clip.data.items = [{ id: "i1", url: VIDEO_URL, name: "clip.mp4", preview: VIDEO_URL }];
    useStore.getState().addNode(clip);
    const target = model("wan-3.0", { mode: "first-frame" });

    const mediaId = await useStore.getState().sendVideoLastFrameToNode({ sourceId: clip.id, targetId: target.id });

    expect(grabMock()).toHaveBeenCalledWith(VIDEO_URL, "end");
    expect(mediaId).toBeTruthy();
    expect(useStore.getState().edges.some((e) => e.source === mediaId && e.target === target.id)).toBe(true);
  });

  it("refuses without a rendered video — nothing is created, no frame is grabbed", async () => {
    fresh();
    const src = model("wan-3.0"); // never ran
    const target = model("wan-3.0", { mode: "first-frame" });
    const before = useStore.getState().nodes.length;

    const mediaId = await useStore.getState().sendVideoLastFrameToNode({ sourceId: src.id, targetId: target.id });

    expect(mediaId).toBeNull();
    expect(grabMock()).not.toHaveBeenCalled();
    expect(useStore.getState().nodes).toHaveLength(before);
  });

  it("keeps the canvas untouched when the video host blocks frame export", async () => {
    fresh();
    const src = model("wan-3.0");
    giveVideoResult(src.id);
    const target = model("wan-3.0", { mode: "first-frame" });
    const before = useStore.getState().nodes.length;
    grabMock().mockRejectedValueOnce(new Error("The video host doesn't allow frame extraction (missing CORS headers)"));

    const mediaId = await useStore.getState().sendVideoLastFrameToNode({ sourceId: src.id, targetId: target.id });

    expect(mediaId).toBeNull();
    expect(useStore.getState().nodes).toHaveLength(before);
    expect(useStore.getState().edges).toHaveLength(0);
  });

  it("refuses a filled picture input after the grab — no orphan media node", async () => {
    fresh();
    const src = model("wan-3.0");
    giveVideoResult(src.id);
    const target = model("wan-3.0", { mode: "first-frame" });
    fillSeatByPaste(target.id);
    const before = useStore.getState().nodes.length;

    const mediaId = await useStore.getState().sendVideoLastFrameToNode({ sourceId: src.id, targetId: target.id });

    expect(mediaId).toBeNull();
    expect(grabMock()).toHaveBeenCalled();
    expect(useStore.getState().nodes).toHaveLength(before);
  });
});

describe("createVideoBridge", () => {
  it("builds frame + Wan bridge + prompt, stashing the target for auto hand-off", async () => {
    fresh();
    const src = model("wan-3.0");
    giveVideoResult(src.id);
    const target = model("wan-3.0", { mode: "first-frame" });
    const before = useStore.getState().nodes.length;

    const bridgeId = await useStore.getState().createVideoBridge({ sourceId: src.id, targetId: target.id });

    expect(bridgeId).toBeTruthy();
    const st = useStore.getState();
    expect(st.nodes).toHaveLength(before + 3); // frame media + bridge + prompt
    const bridge = st.nodes.find((n) => n.id === bridgeId)!;
    expect(bridge.type).toBe("model");
    expect(bridge.data.modelId).toBe("wan-3.0");
    expect(bridge.data.params).toMatchObject({ mode: "first-frame", resolution: "480P", duration: 3 });
    expect(bridge.data.bridgeTo).toBe(target.id);
    expect(st.nodes.some((n) => String(n.data.label).startsWith("Bridge frame · "))).toBe(true);
    expect(st.nodes.some((n) => String(n.data.label).startsWith("Bridge prompt · "))).toBe(true);
    const frameNode = st.nodes.find((n) => String(n.data.label).startsWith("Bridge frame · "))!;
    expect(st.edges.some((e) => e.source === frameNode.id && e.target === bridgeId && e.targetHandle === "firstFrame")).toBe(true);
    expect(st.edges.some((e) => e.target === bridgeId && e.targetHandle === "prompt")).toBe(true);
    expect(st.runtime[bridgeId!]).toBeUndefined(); // the bridge does not auto-run
  });

  it("omits the stash when no target is chosen", async () => {
    fresh();
    const src = model("wan-3.0");
    giveVideoResult(src.id);

    const bridgeId = await useStore.getState().createVideoBridge({ sourceId: src.id });

    expect(bridgeId).toBeTruthy();
    expect(useStore.getState().nodes.find((n) => n.id === bridgeId)!.data.bridgeTo).toBeUndefined();
  });

  it("validates the stashed target before grabbing anything", async () => {
    fresh();
    const src = model("wan-3.0");
    giveVideoResult(src.id);
    const target = model("wan-3.0", { mode: "first-frame" });
    fillSeatByPaste(target.id);
    const before = useStore.getState().nodes.length;

    const bridgeId = await useStore.getState().createVideoBridge({ sourceId: src.id, targetId: target.id });

    expect(bridgeId).toBeNull();
    expect(grabMock()).not.toHaveBeenCalled();
    expect(useStore.getState().nodes).toHaveLength(before);
  });

  it("refuses without a rendered video", async () => {
    fresh();
    const src = model("wan-3.0");
    const bridgeId = await useStore.getState().createVideoBridge({ sourceId: src.id });
    expect(bridgeId).toBeNull();
    expect(grabMock()).not.toHaveBeenCalled();
  });
});

describe("continueBridgeAfterRun", () => {
  async function builtBridge() {
    const src = model("wan-3.0");
    giveVideoResult(src.id);
    const target = model("wan-3.0", { mode: "first-frame" });
    const bridgeId = (await useStore.getState().createVideoBridge({ sourceId: src.id, targetId: target.id }))!;
    return { target, bridgeId };
  }

  it("wires the finished bridge's last frame into the stashed target", async () => {
    fresh();
    const { target, bridgeId } = await builtBridge();
    const before = useStore.getState().nodes.length;

    const ok = await continueBridgeAfterRun(bridgeId, VIDEO_URL);

    expect(ok).toBe(true);
    expect(grabMock()).toHaveBeenCalledWith(VIDEO_URL, "end");
    const st = useStore.getState();
    expect(st.nodes).toHaveLength(before + 1);
    const media = st.nodes[st.nodes.length - 1];
    expect(String(media.data.label)).toMatch(/^Last frame · Bridge · /);
    expect(st.edges.some((e) => e.source === media.id && e.target === target.id && e.targetHandle === "firstFrame")).toBe(true);
    expect(st.log.some((l) => l.msg.includes("Bridge hand-off"))).toBe(true);
  });

  it("is a no-op for a node that was not built as a bridge", async () => {
    fresh();
    const plain = model("wan-3.0");
    giveVideoResult(plain.id);
    const before = useStore.getState().nodes.length;

    const ok = await continueBridgeAfterRun(plain.id, VIDEO_URL);

    expect(ok).toBe(false);
    expect(grabMock()).not.toHaveBeenCalled();
    expect(useStore.getState().nodes).toHaveLength(before);
  });

  it("returns false when the stashed target disappeared", async () => {
    fresh();
    const { bridgeId } = await builtBridge();
    grabMock().mockClear(); // setup grabbed its own frame; only the hand-off counts here
    // Delete the target behind the bridge's back.
    const targetId = useStore.getState().nodes.find((n) => n.id === bridgeId)!.data.bridgeTo as string;
    useStore.setState({ nodes: useStore.getState().nodes.filter((n) => n.id !== targetId) });
    const before = useStore.getState().nodes.length;

    const ok = await continueBridgeAfterRun(bridgeId, VIDEO_URL);

    expect(ok).toBe(false);
    expect(grabMock()).not.toHaveBeenCalled();
    expect(useStore.getState().nodes).toHaveLength(before);
  });

  it("lets a frame-grab failure throw (the engine logs it; the render already succeeded)", async () => {
    fresh();
    const { bridgeId } = await builtBridge();
    const before = useStore.getState().nodes.length;
    grabMock().mockRejectedValueOnce(new Error("cors blocked"));

    await expect(continueBridgeAfterRun(bridgeId, VIDEO_URL)).rejects.toThrow("cors blocked");
    expect(useStore.getState().nodes).toHaveLength(before);
  });
});
