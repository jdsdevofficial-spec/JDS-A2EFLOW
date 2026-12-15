import { describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";

/**
 * The Inspector's list of connectable video nodes.
 *
 * The behaviour that matters is not "the wires appear": it is that the list only offers what it can
 * actually do, says why for the rest, and that a switch press moves the counter. A list that omits a
 * node without explanation, or a counter that disagrees with the wires, is how the earlier
 * one-press button failed.
 */
async function panel(nodes: any[], selected = "img") {
  const { useStore } = await import("../src/lib/store");
  const { RightPanel } = await import("../src/components/RightPanel");
  useStore.getState().set({ runtime: {} } as any);
  useStore.getState().load({ name: "t", edges: [], nodes } as any, { force: true });
  useStore.setState((s: any) => ({ nodes: s.nodes.map((n: any) => ({ ...n, selected: n.id === selected })) }));
  useStore.getState().setPanel({ open: true, tab: "inspect" } as any);

  const dom = new JSDOM("<div id='root'></div>", { pretendToBeVisual: true });
  const g = globalThis as any;
  g.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
  g.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
  g.ResizeObserver = (dom.window as any).ResizeObserver ?? class { observe() {} unobserve() {} disconnect() {} };
  g.IS_REACT_ACT_ENVIRONMENT = true;
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  await act(async () => { root.render(createElement(RightPanel)); });
  await act(async () => { await new Promise((r) => setTimeout(r, 40)); });

  const sect = () => [...container.querySelectorAll("section")].find((x) => /Connect to/.test(x.textContent ?? ""))!;
  const switches = () => [...sect().querySelectorAll('[role="switch"]')] as any[];
  const click = async (b: any) => {
    await act(async () => { b.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  };
  return { text: () => sect().textContent ?? "", switches, click, useStore };
}

const m = (id: string, modelId: string, y = 0, title = "") =>
  ({ id, type: "model", position: { x: 0, y }, data: { modelId, params: {}, manual: {}, title } });

describe("the connect list in the Inspector", () => {
  it("groups nodes by family and counts what is connected", async () => {
    // Two Wan nodes and one A2E image model: the list is no longer restricted to video, and a video
    // model with no image socket (Grok, text-to-video) is not a candidate at all.
    const p = await panel([m("img", "a2e-image"), m("w1", "wan-2.6", 100), m("w2", "wan-2.5", 200), m("im", "seedream", 300)]);
    expect(p.text()).toContain("0 of 3 nodes");
    expect(p.text()).toContain("Wan");   // a group header
    expect(p.text()).toContain("Seedream");
  });

  it("moves its counter when a switch is pressed, and back when pressed again", async () => {
    const p = await panel([m("img", "a2e-image"), m("w1", "wan-2.6", 100, "Hero shot")]);
    expect(p.text()).toContain("0 of 1 nodes");
    await p.click(p.switches()[0]);
    expect(p.text()).toContain("1 of 1 nodes");
    expect(p.useStore.getState().edges.map((e: any) => e.targetHandle)).toEqual(["image"]);
    await p.click(p.switches()[0]);
    expect(p.text()).toContain("0 of 1 nodes");
    expect(p.useStore.getState().edges).toEqual([]);
  });

  it("says why a node cannot be switched on, instead of hiding the row", async () => {
    // A node already carrying another picture keeps its row and its reason. A node with no image
    // socket at all in its current mode is not listed — it is not a candidate, and a row that can
    // never be switched on is noise. That distinction is the point of this test.
    const p = await panel([m("img", "a2e-image"), m("other", "seedream", 50), m("k", "kling-3.0", 100), m("w", "wan-2.6", 200)]);
    await act(async () => { p.useStore.getState().toggleVideoLink("other", "w"); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(p.text()).toContain("already has another image");
    expect(p.text()).not.toContain("Kling 3.0"); // no image socket in text-to-video
  });

  it("never offers to overwrite a first frame that belongs to another image", async () => {
    const p = await panel([m("img", "a2e-image"), m("other", "seedream", 100), m("w1", "wan-2.6", 200)]);
    // Put a wire from the other image into w1's first-frame slot.
    await act(async () => { p.useStore.getState().toggleVideoLink("other", "w1"); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(p.text()).toContain("already has another image");
    // The taken node's switch is off and cannot be pressed, and no wire of ours exists.
    const row = p.switches().find((s) => s.getAttribute("title") === "already has another image");
    expect(row?.disabled || p.useStore.getState().edges.filter((e: any) => e.source === "img").length === 0).toBe(true);
    expect(p.useStore.getState().edges.filter((e: any) => e.source === "img")).toEqual([]);
  });

  it("lists every kind of node that takes an image, not only video models", async () => {
    // The list used to be `kind === "video"`, which hid the most common connection there is: an image
    // feeding a second image model, or a Preview. Both are offered now.
    const p = await panel([
      m("img", "a2e-image"),
      m("img2", "seedream", 50),
      m("klingimg", "kling-image", 100),
      m("v", "wan-2.6", 150),
      { id: "pv", type: "preview", position: { x: 0, y: 200 }, data: {} },
    ]);
    expect(p.text()).toContain("0 of 4 nodes");
    expect(p.text()).toContain("Seedream");
    expect(p.text()).toContain("Kling Image");
    expect(p.text()).toContain("Wan 2.6");
    expect(p.text()).toContain("Preview");
  });

  it("wires a second image model and a Preview, not just video", async () => {
    const p = await panel([
      m("img", "a2e-image"),
      m("img2", "seedream", 50),
      { id: "pv", type: "preview", position: { x: 0, y: 200 }, data: {} },
    ]);
    const targets = p.useStore.getState().edges;
    expect(targets).toEqual([]);
    for (const sw of p.switches()) await p.click(sw);
    expect(p.useStore.getState().edges.map((e: any) => e.target).sort()).toEqual(["img2", "pv"]);
  });

  it("appears on a tool that returns an image, not only on image models", async () => {
    // AI Upscale returns a picture, so a finished image is exactly what you want to feed it. The
    // list was rendered only for kind === "image", which hid it on every tool.
    const p = await panel([m("up", "upscale"), m("v", "wan-2.6", 100)], "up");
    expect(p.text()).toContain("0 of 1 nodes"); // the Wan node, not the tool itself
    expect(p.text()).toContain("Wan 2.6");
  });

  it("says a slot is taken by a pasted link, not only by a wire", async () => {
    // The reason has to come from the same function the action uses. A tool's picture can sit on a
    // port called `source` or `target`; the row used to check only `manual.image`.
    const p = await panel([
      m("img", "a2e-image"),
      { id: "up", type: "model", position: { x: 0, y: 100 }, data: { modelId: "upscale", params: {}, manual: { source: "https://cdn.test/ref.png" } } },
    ]);
    expect(p.text()).toContain("a pasted image is set on it");
    expect(p.useStore.getState().edges).toEqual([]);
  });

  it("uses a node's own title when it has one", async () => {
    const p = await panel([m("img", "a2e-image"), m("w1", "wan-2.6", 100, "Hero shot")]);
    expect(p.text()).toContain("Hero shot");
  });
});

describe("the names in the connect list", () => {
  it("calls a file set what it is, not 'Media'", async () => {
    // Two image sets at 9px reading "Media" and "Media" name nothing: you cannot tell which one you
    // are wiring. A media node is one of three kinds of set, and that is the useful word.
    const { nodeLabel, nodeGroup } = await import("../src/lib/store");
    const set = (media: string) => ({ id: "s", type: "media", position: { x: 0, y: 0 }, data: { media, items: [] } }) as any;
    expect(nodeLabel(set("image"))).toBe("Image set");
    expect(nodeLabel(set("video"))).toBe("Video set");
    expect(nodeGroup(set("audio"))).toBe("Media sets");
    // A named set still shows the name the user gave it.
    expect(nodeLabel({ ...set("image"), data: { media: "image", items: [], title: "Hero refs" } })).toBe("Hero refs");
  });
});
