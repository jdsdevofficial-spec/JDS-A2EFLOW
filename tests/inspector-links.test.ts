import { beforeEach, describe, expect, it } from "vitest";
import { imageSeat, useStore } from "../src/lib/store";

/**
 * The Inspector's per-node switches.
 *
 * The list offers every video node a selected image could feed, one switch each. Two properties are
 * what make it safe to press: a switch that is off never overwrites a wire somebody else made, and a
 * switch that is on only ever removes *this* image's wire.
 */
const node = (id: string, modelId: string, y = 0, title = "") => ({
  id, type: "model", position: { x: 0, y }, data: { modelId, params: {}, manual: {}, title },
});

beforeEach(() => useStore.getState().set({ runtime: {} } as any));

describe("toggling a video node on and off", () => {
  it("adds a wire on, and takes exactly that wire back off", () => {
    useStore.getState().load({
      name: "t", edges: [], nodes: [node("img", "a2e-image"), node("v", "wan-2.6", 200)],
    } as any, { force: true });
    expect(useStore.getState().toggleVideoLink("img", "v")).toBe(true);
    const [edge] = useStore.getState().edges;
    expect(edge.source).toBe("img");
    expect(edge.targetHandle).toBe("image");

    expect(useStore.getState().toggleVideoLink("img", "v")).toBe(false);
    expect(useStore.getState().edges).toEqual([]);
  });

  it("does not disturb another image's wire when switching off", () => {
    useStore.getState().load({
      name: "t",
      nodes: [node("img", "a2e-image"), node("other", "seedream", 100), node("v", "wan-2.6", 200)],
      edges: [{ id: "e0", source: "other", sourceHandle: "out", target: "v", targetHandle: "img2" }],
    } as any, { force: true });
    // Another source may sit on a different slot of the same node; switching ours off must leave it.
    const before = useStore.getState().edges.length;
    useStore.getState().toggleVideoLink("img", "v");
    expect(useStore.getState().edges.length).toBe(before + 1);
    useStore.getState().toggleVideoLink("img", "v");
    expect(useStore.getState().edges.map((e) => e.source)).toEqual(["other"]);
  });

  it("will not switch on over a first frame that is already taken", () => {
    useStore.getState().load({
      name: "t",
      nodes: [node("img", "a2e-image"), node("other", "seedream", 100), node("v", "wan-2.6", 200)],
      edges: [{ id: "e0", source: "other", sourceHandle: "out", target: "v", targetHandle: "image" }],
    } as any, { force: true });
    expect(useStore.getState().toggleVideoLink("img", "v")).toBe(false);
    expect(useStore.getState().edges.map((e) => e.source)).toEqual(["other"]);
  });

  it("has no seat on a node whose mode hides its image input", () => {
    useStore.getState().load({
      name: "t", edges: [], nodes: [node("img", "a2e-image"), node("kling", "kling-3.0", 200)],
    } as any, { force: true });
    expect(imageSeat(useStore.getState().nodes.find((n) => n.id === "kling")!, [])).toBeNull();
    expect(useStore.getState().toggleVideoLink("img", "kling")).toBe(false);
    // The same node accepts the wire once it is switched to image-to-video.
    useStore.getState().updateParams("kling", { mode: "image-to-video" });
    expect(useStore.getState().toggleVideoLink("img", "kling")).toBe(true);
  });

  it("never fills a Kling end-frame slot", () => {
    useStore.getState().load({
      name: "t",
      nodes: [node("img", "a2e-image"), node("other", "seedream", 100), node("kling", "kling-3.0", 200)],
      edges: [{ id: "e0", source: "other", sourceHandle: "out", target: "kling", targetHandle: "image" }],
    } as any, { force: true });
    useStore.getState().updateParams("kling", { mode: "image-to-video" });
    expect(useStore.getState().toggleVideoLink("img", "kling")).toBe(false);
    expect(useStore.getState().edges.map((e) => e.targetHandle)).toEqual(["image"]);
  });

  it("undoes and redoes each press as one step", () => {
    useStore.getState().load({
      name: "t", edges: [], nodes: [node("img", "a2e-image"), node("v", "wan-2.6", 200)],
    } as any, { force: true });
    useStore.getState().toggleVideoLink("img", "v");
    expect(useStore.getState().edges.length).toBe(1);
    useStore.getState().undo();
    expect(useStore.getState().edges.length).toBe(0);
    useStore.getState().redo();
    expect(useStore.getState().edges.length).toBe(1);
    // Switching off is a pressed switch too, and undo has to bring it back.
    useStore.getState().toggleVideoLink("img", "v");
    expect(useStore.getState().edges.length).toBe(0);
    useStore.getState().undo();
    expect(useStore.getState().edges.length).toBe(1);
  });

  it("survives save and reload, like a hand-drawn wire", () => {
    useStore.getState().load({
      name: "t", edges: [], nodes: [node("img", "a2e-image"), node("v", "wan-2.6", 200)],
    } as any, { force: true });
    useStore.getState().toggleVideoLink("img", "v");
    const saved = JSON.parse(JSON.stringify({ nodes: useStore.getState().nodes, edges: useStore.getState().edges }));
    useStore.getState().set({ runtime: {} } as any);
    useStore.getState().load(saved, { force: true });
    expect(useStore.getState().edges.map((e: any) => `${e.source}->${e.target}:${e.targetHandle}`)).toEqual(["img->v:image"]);
  });

  it("drops the wire when its socket or its node goes away", () => {
    const fresh = () => {
      useStore.getState().set({ runtime: {} } as any);
      useStore.getState().load({ name: "t", edges: [], nodes: [node("img", "a2e-image"), node("k", "kling-3.0", 200)] } as any, { force: true });
      useStore.getState().updateParams("k", { mode: "image-to-video" });
      useStore.getState().toggleVideoLink("img", "k");
    };
    fresh();
    expect(useStore.getState().edges.length).toBe(1);
    // Switching the node to a mode with no image socket must not leave an invisible wire behind.
    useStore.getState().updateParams("k", { mode: "text-to-video" });
    expect(useStore.getState().edges).toEqual([]);

    fresh();
    useStore.getState().deleteNode("k");
    expect(useStore.getState().edges).toEqual([]);

    fresh();
    useStore.getState().deleteNode("img");
    expect(useStore.getState().edges).toEqual([]);
  });

  it("records one undo step per switch, not one per wire", () => {
    useStore.getState().load({
      name: "t", edges: [], nodes: [node("img", "a2e-image"), node("a", "wan-2.6", 200), node("b", "wan-2.5", 300)],
    } as any, { force: true });
    const before = useStore.getState().past.length;
    useStore.getState().toggleVideoLink("img", "a");
    useStore.getState().toggleVideoLink("img", "b");
    expect(useStore.getState().past.length).toBe(before + 2);
    expect(useStore.getState().edges.length).toBe(2);
  });
});
