import { describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";

/**
 * The settings a prompt states must be visible *on the node*.
 *
 * The reading (`promptSpecs`) and the strip are both tested on their own; this drives the real node
 * with a real parser wired into it and reads the rendered text, because "it is in a helper" is how the
 * earlier versions of this feature passed their tests while the screen showed nothing.
 */
async function canvas(modelId: string, params: Record<string, unknown>, text: string) {
  const { useStore } = await import("../src/lib/store");
  const { ModelNode } = await import("../src/components/ModelNode");
  useStore.getState().set({ runtime: {}, settings: { ...useStore.getState().settings, compact: false, showHints: false } } as any);
  useStore.getState().load({
    name: "t",
    nodes: [
      { id: "p", type: "parser", position: { x: 0, y: 0 }, data: { text, parse: { mode: "separator", separator: "[", bracketBlocks: true } } },
      { id: "m", type: "model", position: { x: 400, y: 0 }, data: { modelId, params, manual: {} } },
    ],
    edges: [{ id: "e", source: "p", sourceHandle: "out-0", target: "m", targetHandle: "prompt" }],
  } as any, { force: true });

  const dom = new JSDOM("<div id='root'></div>", { pretendToBeVisual: true });
  const g = globalThis as any;
  g.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
  g.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
  g.ResizeObserver = (dom.window as any).ResizeObserver ?? class { observe() {} unobserve() {} disconnect() {} };
  g.IS_REACT_ACT_ENVIRONMENT = true;
  const container = dom.window.document.getElementById("root")!;
  const node = useStore.getState().nodes.find((n) => n.id === "m")!;
  // @xyflow/react's NodeProps are a convenience wrapper: id, data and selected are all this reads.
  const { ReactFlowProvider } = await import("@xyflow/react");
  const element = createElement(
    ReactFlowProvider,
    null,
    createElement(ModelNode as any, { id: "m", data: node.data, selected: false } as any),
  );
  await act(async () => { createRoot(container).render(element); });
  await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
  return { text: container.textContent ?? "", html: container.innerHTML, useStore };
}

const BLOCK = "[a creature in the shallows, medium shot, photorealistic, 9:16 vertical, 3 seconds, 8K resolution.]";

describe("a prompt's settings on the node", () => {
  it("shows a ratio it takes, marked where the value is", async () => {
    const p = await canvas("seedream", { model_version: "5.5" }, BLOCK);
    expect(p.text).toContain("From the prompt");
    // The apply happens at build time, not by writing the store, so the node's saved params stay
    // untouched — and the field is marked so the source of the value is still visible.
    expect(p.useStore.getState().nodes.find((n) => n.id === "m")!.data.params.aspect_ratio).toBeUndefined();
    expect(p.html).toContain("prompt 9:16");
  });

  it("shows 8K refused on a model that stops at 2K, with the model's own list", async () => {
    // The reported case. The row must say what is offered, and the node must not have been set to a
    // resolution it never published.
    const p = await canvas("seedream", { model_version: "5.5" }, BLOCK);
    expect(p.text).toContain("Resolution 8K — this model offers 1K, 1.5K, 2K");
    expect(p.html).toContain("asked 8K");
  });

  it("keeps a hand-set value and says so, instead of looking applied", async () => {
    const p = await canvas("seedream", { model_version: "5.5", aspect_ratio: "16:9" }, BLOCK);
    expect(p.text).toContain("not applied");
    expect(p.text).toContain("16:9");
  });

  it("marks the control itself, so the value's source is visible where the value is", async () => {
    const p = await canvas("seedream", { model_version: "5.5", aspect_ratio: "16:9" }, BLOCK);
    // The field header carries the mark; the strip carries the reason.
    expect(p.html).toContain("asked 9:16");
  });

  it("marks an applied control too", async () => {
    const p = await canvas("seedream", { model_version: "5.5" }, BLOCK);
    expect(p.html).toContain("prompt 9:16");
  });

  it("renders nothing when the prompt states no settings", async () => {
    const p = await canvas("seedream", { model_version: "5.5" }, "[a creature in the shallows, medium shot.]");
    expect(p.text).not.toContain("From the prompt");
  });
});
