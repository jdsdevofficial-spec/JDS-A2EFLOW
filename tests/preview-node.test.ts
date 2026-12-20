import { beforeEach, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { ReactFlowProvider } from "@xyflow/react";
import { JSDOM } from "jsdom";

/**
 * A Preview owns the display of whatever is wired into it, and it takes exactly one source.
 *
 * Two rules, both about what a person sees: (1) when a node's output runs into a Preview, the source
 * card and the inspector point at the Preview instead of showing the same output again in a second
 * frame; (2) only one node may be wired to a Preview — a second connection replaces the first, on
 * the canvas and in graphs saved before the rule existed.
 */

const IMG = "https://cdn.test/out.png";

const media = (id: string, y = 0) => ({ id, type: "media", position: { x: 0, y }, data: { media: "image", items: [] } });
const preview = (id: string, y = 0) => ({ id, type: "preview", position: { x: 400, y }, data: {} });
const edge = (id: string, source: string, target: string) => ({ id, source, sourceHandle: "out", target, targetHandle: "in" });

const load = (nodes: any[], edges: any[] = [], results?: Record<string, any[]>) =>
  useStore.getState().load({ name: "t", nodes, edges, results } as any, { force: true });

let useStore: typeof import("../src/lib/store").useStore;
let feedsPreview: typeof import("../src/lib/store").feedsPreview;
let oneSourcePerPreview: typeof import("../src/lib/store").oneSourcePerPreview;

beforeEach(async () => {
  ({ useStore, feedsPreview, oneSourcePerPreview } = await import("../src/lib/store"));
});

describe("only one node can connect to a preview", () => {
  it("replaces the wire instead of stacking a second one", async () => {
    load([media("a"), media("b", 100), preview("p")]);
    useStore.getState().connect({ source: "a", sourceHandle: "out", target: "p", targetHandle: "in" } as any);
    useStore.getState().connect({ source: "b", sourceHandle: "out", target: "p", targetHandle: "in" } as any);
    const into = useStore.getState().edges.filter((e) => e.target === "p");
    expect(into).toHaveLength(1);
    expect(into[0].source).toBe("b");
  });

  it("trims graphs saved before the rule, keeping the most recent wire", async () => {
    load(
      [media("a"), media("b", 100), media("c", 200), preview("p")],
      [edge("e1", "a", "p"), edge("e2", "b", "p"), edge("e3", "c", "p")],
    );
    const into = useStore.getState().edges.filter((e) => e.target === "p");
    expect(into.map((e) => e.id)).toEqual(["e3"]);
  });

  it("leaves other ports alone", () => {
    const nodes = [media("a"), media("b", 100), preview("p")];
    const edges = [edge("e1", "a", "p"), edge("e2", "a", "b")];
    // b is not a preview, so its wire survives even though it shares a source with a trimmed one.
    expect(oneSourcePerPreview(nodes, edges).map((e) => e.id).sort()).toEqual(["e1", "e2"]);
  });
});

describe("a connected preview owns the display", () => {
  it("knows which nodes feed a preview, including through a chain", () => {
    const nodes = [media("a"), preview("p1"), preview("p2"), media("b", 100)];
    const edges = [edge("e1", "a", "p1"), edge("e2", "p1", "p2"), edge("e3", "b", "b")].filter((e) => e.source !== e.target);
    expect(feedsPreview(nodes, edges, "a")).toBe(true);
    // The first preview feeds the second: the end of the chain is the only display.
    expect(feedsPreview(nodes, edges, "p1")).toBe(true);
    expect(feedsPreview(nodes, edges, "p2")).toBe(false);
    expect(feedsPreview(nodes, [edge("e3", "b", "p2")], "b")).toBe(true);
    expect(feedsPreview(nodes, [], "a")).toBe(false);
  });
});

/* ───────── rendered on the card ───────── */

async function mount(Component: any, nodeId: string, nodes: any[], edges: any[], results?: Record<string, any[]>, runtime?: Record<string, Record<string, any>>) {
  load(nodes, edges, results);
  for (const [id, state] of Object.entries(runtime ?? {})) useStore.getState().setRuntime(id, state as any);
  const dom = new JSDOM("<div id='root'></div>", { pretendToBeVisual: true });
  const g = globalThis as any;
  g.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
  g.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
  g.ResizeObserver = (dom.window as any).ResizeObserver ?? class { observe() {} unobserve() {} disconnect() {} };
  g.IS_REACT_ACT_ENVIRONMENT = true;

  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  const node = useStore.getState().nodes.find((n) => n.id === nodeId)!;
  const extra = node.type === "model" ? { def: (await import("../src/lib/registry")).getDef(node.data.modelId) } : {};
  await act(async () => {
    root.render(
      createElement(
        ReactFlowProvider,
        null,
        createElement(Component as any, { id: nodeId, data: node.data, selected: false, type: node.type, dragging: false, zIndex: 1, isConnectable: true, positionAbsoluteX: 0, positionAbsoluteY: 0, ...extra } as any),
      ),
    );
  });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  return { text: container.textContent ?? "", html: container.innerHTML, root };
}

const modelWithResult = () => ({
  id: "m", type: "model", position: { x: 0, y: 0 },
  data: { modelId: "a2e-image", params: { model_type: "a2e-v3", prompt: "a fox" }, manual: {} },
});

describe("the model card, rendered", () => {
  it("points at the preview instead of showing the output twice", { timeout: 30_000 }, async () => {
    const { ModelNode } = await import("../src/components/ModelNode");
    const { text, html } = await mount(ModelNode, "m", [modelWithResult(), preview("p")], [edge("e1", "m", "p")], { m: [{ type: "image", url: IMG }] });
    expect(text).toContain("Output shown in the connected Preview");
    expect(html).not.toContain(IMG);
  });

  it("shows the output itself when nothing is connected to a preview", { timeout: 30_000 }, async () => {
    const { ModelNode } = await import("../src/components/ModelNode");
    const { html } = await mount(ModelNode, "m", [modelWithResult()], [], { m: [{ type: "image", url: IMG }] });
    expect(html).toContain(IMG);
  });

  it("does not present a partly failed batch as an unqualified success", { timeout: 30_000 }, async () => {
    const { ModelNode } = await import("../src/components/ModelNode");
    const { text, html } = await mount(
      ModelNode,
      "m",
      [modelWithResult()],
      [],
      { m: [{ type: "image", url: IMG }] },
      { m: { status: "done", failedOutputs: ["one task timed out"], totalOutputs: 2 } },
    );
    expect(text).toContain("Partial output: 1 of 2 tasks failed");
    expect(text).toContain("Failure details");
    expect(html).toContain("one task timed out");
  });
});

describe("the preview card, rendered", () => {
  it("is the display for what is wired into it", { timeout: 30_000 }, async () => {
    const { PreviewNode } = await import("../src/components/InputNodes");
    const { html } = await mount(PreviewNode, "p", [modelWithResult(), preview("p")], [edge("e1", "m", "p")], { m: [{ type: "image", url: IMG }] });
    expect(html).toContain(IMG);
  });

  it("defers to the preview it feeds when chained", { timeout: 30_000 }, async () => {
    const { PreviewNode } = await import("../src/components/InputNodes");
    const { text, html } = await mount(
      PreviewNode, "p1",
      [modelWithResult(), preview("p1"), preview("p2", 100)],
      [edge("e1", "m", "p1"), edge("e2", "p1", "p2")],
      { m: [{ type: "image", url: IMG }] },
    );
    expect(text).toContain("Output shown in the connected Preview");
    expect(html).not.toContain(IMG);
  });
});
