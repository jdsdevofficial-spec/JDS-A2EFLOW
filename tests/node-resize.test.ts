import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { ReactFlowProvider } from "@xyflow/react";
import { JSDOM } from "jsdom";

/**
 * Nodes are resizable on both axes — especially the upload nodes and the preview.
 *
 * The report was "can we make the nodes resizeable specially the upload nodes and preview
 * nodes". Width existed as a near-invisible right-edge pill; height did not exist at all.
 * Every shell node now gets a real corner resizer, and — the point of resizing — media
 * grows with the node instead of sitting at fixed pixel caps: upload thumbnails reflow into
 * a third column and larger cells on a wider node, and Preview results contain inside the
 * node's enforced box. Unresized nodes keep the classic fixed look.
 */

let useStore: typeof import("../src/lib/store").useStore;
let fitInBox: typeof import("../src/lib/fit").fitInBox;

beforeEach(async () => {
  ({ useStore } = await import("../src/lib/store"));
  ({ fitInBox } = await import("../src/lib/fit"));
});

const IMG = "https://cdn.test/out.png";

const mediaNode = (width?: number, height?: number) => ({
  id: "up",
  type: "media",
  position: { x: 0, y: 0 },
  ...(width ? { width } : {}),
  ...(height ? { height } : {}),
  data: {
    media: "image",
    items: [
      { id: "i1", url: "https://cdn.test/a.png", name: "a.png" },
      { id: "i2", url: "https://cdn.test/b.png", name: "b.png" },
    ],
  },
});

const previewNode = (width?: number, height?: number) => ({
  id: "pv",
  type: "preview",
  position: { x: 400, y: 0 },
  ...(width ? { width } : {}),
  ...(height ? { height } : {}),
  data: {},
});

// A preview displays what is wired into it, so the result lives on a feeding model node.
const modelSource = () => ({ id: "m", type: "model", position: { x: 0, y: 0 }, data: { modelId: "a2e-image", params: {}, manual: {} } });
const wire = [{ id: "e1", source: "m", sourceHandle: "out", target: "pv", targetHandle: "in" }];

/**
 * jsdom's CSS serializer merges equal `max-width`/`max-height` into a non-standard
 * `max-size` shorthand; real browsers keep the two properties. Accept either.
 */
const sized = (html: string, px: number) => new RegExp(`max-(?:size|width):\\s*${px}px`).test(html);

async function mount(Component: any, nodeId: string, nodes: any[], edges: any[] = [], results?: Record<string, any[]>, selected = true) {
  useStore.getState().load({ name: "t", nodes, edges, results } as any, { force: true });
  const dom = new JSDOM("<div id='root'></div>", { pretendToBeVisual: true });
  const g = globalThis as any;
  g.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
  g.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
  g.ResizeObserver = (dom.window as any).ResizeObserver ?? class { observe() {} unobserve() {} disconnect() {} };
  g.IS_REACT_ACT_ENVIRONMENT = true;
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  const node = useStore.getState().nodes.find((n) => n.id === nodeId)!;
  await act(async () => {
    root.render(
      createElement(
        ReactFlowProvider,
        null,
        createElement(Component as any, { id: nodeId, data: node.data, selected, type: node.type, dragging: false, zIndex: 1, isConnectable: true, positionAbsoluteX: 0, positionAbsoluteY: 0 } as any),
      ),
    );
  });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  return { text: container.textContent ?? "", html: container.innerHTML, root };
}

describe("the contain-fit budget for a resized box", () => {
  it("is bound by width for landscape media, by height for portrait", () => {
    expect(fitInBox(16 / 9, { w: 400, h: 250 })).toBe(400); // 400×225 fits
    expect(fitInBox(9 / 16, { w: 400, h: 250 })).toBe(250); // 141×250 fits
    expect(fitInBox(1, { w: 400, h: 250 })).toBe(250);
    expect(fitInBox(undefined, { w: 400, h: 250 })).toBe(250); // unknown ratio: safe square
    expect(fitInBox(2, { w: 300, h: 400 })).toBe(300);
  });
});

describe("prompt text area follows the node size", () => {
  it("fills the resized node body instead of keeping a fixed-height box", { timeout: 30_000 }, async () => {
    const { PromptNode } = await import("../src/components/InputNodes");
    const prompt = { id: "prompt", type: "prompt", position: { x: 0, y: 0 }, width: 420, height: 480, data: { text: "A prompt that should use the available node space." } };
    const { html } = await mount(PromptNode, "prompt", [prompt]);
    expect(html).toContain("h-full min-h-full flex-col");
    expect(html).toContain("flex min-h-0 flex-1 flex-col");
    expect(html).toContain("min-h-[78px] flex-1 resize-none");
  });
});

describe("the upload node resizes on both axes and grows its media", () => {
  it("carries the full corner resizer, not just the width pill", { timeout: 30_000 }, async () => {
    const { MediaNode } = await import("../src/components/InputNodes");
    const { html } = await mount(MediaNode, "up", [mediaNode()]);
    // One control = the old single-axis pill; the corner resizer renders several.
    expect(html.split("react-flow__resize-control").length - 1).toBeGreaterThanOrEqual(4);
  });

  /**
   * The corner handles were reported "too ugly": the stock resizer draws a box outline plus
   * eight square handles (four of them on edge midpoints). The redesign is four round knobs,
   * one per corner — and nothing else.
   */
  it("shows four round corner knobs and no box outline or edge handles", { timeout: 30_000 }, async () => {
    const { PreviewNode } = await import("../src/components/InputNodes");
    const { html } = await mount(PreviewNode, "pv", [modelSource(), previewNode()], wire, { m: [{ type: "image", url: IMG }] });
    // Exactly four controls: the corners. Edge handles and line controls would each add more.
    expect(html.split("react-flow__resize-control").length - 1).toBe(4);
    // The knob is a circle in the node's color, not a square blob.
    expect(html).toContain("border-radius: 999px");
  });

  it("reflows thumbnails into a third column and larger cells on a wider node", { timeout: 30_000 }, async () => {
    const { MediaNode } = await import("../src/components/InputNodes");
    const wide = await mount(MediaNode, "up", [mediaNode(700)]);
    // 3 columns at 700px; cell = (700 − 32 − 2×10) / 3 = 216 → thumbnails fill 216px.
    expect(wide.html).toContain("grid-cols-3");
    expect(sized(wide.html, 216)).toBe(true);

    const classic = await mount(MediaNode, "up", [mediaNode()]);
    // Unresized keeps the classic 340-wide two-column look (cell 149px).
    expect(classic.html).toContain("grid-cols-2");
    expect(classic.html).not.toContain("grid-cols-3");
    expect(sized(classic.html, 149)).toBe(true);
  });
});

describe("the preview resizes on both axes and grows its results", () => {
  it("contains results inside the node's enforced box", { timeout: 30_000 }, async () => {
    const { PreviewNode } = await import("../src/components/InputNodes");
    // 600×400 → inner box 574×322 → unknown-ratio budget = min(574, 322) = 322.
    const { html } = await mount(PreviewNode, "pv", [modelSource(), previewNode(600, 400)], wire, { m: [{ type: "image", url: IMG }] });
    expect(html.split("react-flow__resize-control").length - 1).toBeGreaterThanOrEqual(4);
    expect(sized(html, 322)).toBe(true);
  });

  it("keeps the classic fixed cap when the node was never resized", { timeout: 30_000 }, async () => {
    const { PreviewNode } = await import("../src/components/InputNodes");
    const { html } = await mount(PreviewNode, "pv", [modelSource(), previewNode()], wire, { m: [{ type: "image", url: IMG }] });
    expect(sized(html, 260)).toBe(true);
  });
});

describe("the locked demo preset cannot be reshaped", () => {
  it("drops dimension changes for locked nodes and leaves visitor nodes free", async () => {
    useStore.getState().set({ apiKeySet: true, runtime: {} } as any);
    useStore.getState().load({
      name: "locked",
      nodes: [
        { id: "x", type: "model", position: { x: 0, y: 0 }, data: { modelId: "a2e-image", params: {}, manual: {}, demoLocked: true } },
        { id: "u", type: "model", position: { x: 0, y: 300 }, data: { modelId: "a2e-image", params: {}, manual: {} } },
      ],
      edges: [],
    } as any, { force: true });
    vi.stubGlobal("window", { location: { pathname: "/demo" } });
    const S = () => useStore.getState();

    S().onNodesChange([{ id: "x", type: "dimensions", dimensions: { width: 500, height: 400 }, setAttributes: true } as any]);
    expect(S().nodes.find((n) => n.id === "x")!.width).toBeUndefined();
    expect(S().nodes.find((n) => n.id === "x")!.height).toBeUndefined();

    S().onNodesChange([{ id: "u", type: "dimensions", dimensions: { width: 500, height: 400 }, setAttributes: true } as any]);
    expect(S().nodes.find((n) => n.id === "u")!.width).toBe(500);
    expect(S().nodes.find((n) => n.id === "u")!.height).toBe(400);
    vi.unstubAllGlobals();
  });
});
