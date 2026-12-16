import { describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";

/**
 * The gesture on the canvas, driven for real.
 *
 * `drag-lock.test.ts` pins the decision; this mounts `Canvas`, puts the pointer on a node and checks
 * the two things a person would: the first press selects the object and leaves it where it is, and the
 * second press — on the now-selected object — is the one that moves it.
 *
 * It also pins the thing that made "moving around hard": the press that lands on a node must not be
 * able to pan the canvas, and the press that lands on empty canvas must. Both are ReactFlow's own
 * `nopan` rule, which it reads off each node's `draggable` on the render this test drives.
 */
/**
 * ReactFlow reads a handful of browser globals at import time and on every pointer move. The test
 * environment is Node, so they are installed *before* the module graph is loaded — after is too late
 * for the `DOMMatrixReadOnly` it captures in a module-level const.
 */
const dom = new JSDOM("<div id='root' style='width:1000px;height:800px'></div>", { pretendToBeVisual: true });
const g = globalThis as any;
g.window = dom.window;
g.document = dom.window.document;
Object.defineProperty(g, "navigator", { value: dom.window.navigator, configurable: true });
g.HTMLElement = dom.window.HTMLElement;
g.Element = dom.window.Element;
g.MouseEvent = dom.window.MouseEvent;
// ReactFlow reads these off `window` (not the global), and both drag maths and the pane's transform
// read them. jsdom has neither.
class FakeMatrix { m22 = 1; a = 1; b = 0; c = 0; d = 1; e = 0; f = 0; }
(dom.window as any).DOMMatrixReadOnly = FakeMatrix;
(dom.window as any).DOMMatrix = FakeMatrix;
g.DOMMatrixReadOnly = FakeMatrix;
g.DOMMatrix = FakeMatrix;
g.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
g.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
g.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
g.IS_REACT_ACT_ENVIRONMENT = true;

/** The previous test's tree, unmounted before the next mount — d3's drag listeners outlive a root. */
let live: { root: ReturnType<typeof createRoot>; container: HTMLElement } | null = null;

async function mount() {
  if (live) {
    await act(async () => { live!.root.unmount(); });
    live.container.remove();
    live = null;
  }
  const { useStore } = await import("../src/lib/store");
  const { Canvas } = await import("../src/components/Canvas");
  const { ReactFlowProvider } = await import("@xyflow/react");
  useStore.getState().set({ runtime: {}, settings: { ...useStore.getState().settings, background: "none", minimap: false, controls: false } } as any);
  useStore.getState().load({
    name: "t",
    edges: [],
    nodes: [
      { id: "a", type: "model", position: { x: 0, y: 0 }, width: 300, height: 400, data: { modelId: "a2e-image", params: {}, manual: {} } },
      { id: "b", type: "model", position: { x: 500, y: 0 }, width: 300, height: 400, data: { modelId: "a2e-image", params: {}, manual: {} } },
    ],
  } as any, { force: true });

  // A fresh container per mount: a leftover render tree from the previous test would answer the
  // querySelector with the old classes and the press would be measured against a stale DOM.
  const container = dom.window.document.createElement("div");
  container.id = "root";
  container.style.width = "1000px";
  container.style.height = "800px";
  dom.window.document.body.appendChild(container);
  const root = createRoot(container);
  live = { root, container };
  await act(async () => { root.render(createElement(ReactFlowProvider, null, createElement(Canvas))); });
  await act(async () => { await new Promise((r) => setTimeout(r, 120)); });
  return { container, win: dom.window, useStore, root };
}

const press = async (win: any, el: Element, opts: { shiftKey?: boolean } = {}) => {
  await act(async () => {
    el.dispatchEvent(new win.MouseEvent("mousedown", { bubbles: true, button: 0, ...opts }));
  });
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
};
const release = async (win: any, at?: { x: number; y: number }) => {
  await act(async () => {
    win.dispatchEvent(new win.MouseEvent("mouseup", { bubbles: true, button: 0, clientX: at?.x ?? 0, clientY: at?.y ?? 0 }));
  });
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
};

const cls = (container: Element, id: string) => container.querySelector(`[data-id="${id}"]`)!.getAttribute("class") ?? "";

describe("pressing on the canvas", () => {
  it("holds an unselected object still for the press and selects it only on a clean click", async () => {
    const { container, win, useStore } = await mount();
    const before = { ...useStore.getState().nodes.find((n) => n.id === "a")!.position };
    // Resting state: draggable, which is what ReactFlow turns into `nopan`.
    expect(cls(container, "a")).toContain("nopan");

    await press(win, container.querySelector('[data-id="a"]')!);

    // The press alone must not select: only a clean click does. A press that turns into a
    // drag — panning the canvas past the object — must leave the selection alone.
    expect(useStore.getState().nodes.find((n) => n.id === "a")!.selected).toBeFalsy();
    expect(useStore.getState().nodes.find((n) => n.id === "a")!.position).toEqual(before);
    // The press that may select it is not also the press that moves it: no `nopan`, no `draggable`, so
    // the pane keeps this drag and the canvas moves while the object stays put.
    expect(cls(container, "a")).not.toContain("nopan");
    expect(cls(container, "a")).not.toContain("draggable");

    // Released in place: that is a click, and a click selects.
    await release(win);
    expect(useStore.getState().nodes.find((n) => n.id === "a")!.selected).toBe(true);
  });

  it("never selects when the press turns into a drag", async () => {
    const { container, win, useStore } = await mount();
    await press(win, container.querySelector('[data-id="a"]')!);
    // Released far from the press point: that gesture is a drag across the canvas, not a click.
    await release(win, { x: 400, y: 300 });
    expect(useStore.getState().nodes.find((n) => n.id === "a")!.selected).toBeFalsy();
  });

  it("gives the object back when the press ends, even if the release lands somewhere else", async () => {
    const { container, win } = await mount();
    await press(win, container.querySelector('[data-id="a"]')!);
    expect(cls(container, "a")).not.toContain("nopan");
    // Released on the window, not on the node: the lock must not survive the gesture, or the object
    // can never be moved again until the page reloads.
    await release(win);
    expect(cls(container, "a")).toContain("nopan");
    expect(cls(container, "a")).toContain("draggable");
  });

  it("lets an already-selected object be dragged", async () => {
    const { container, win } = await mount();
    const node = container.querySelector('[data-id="a"]')!;
    await press(win, node);
    await release(win);
    await press(win, node);
    // Nothing is held for a press on a selected object: ReactFlow keeps the drag, so this moves it.
    expect(cls(container, "a")).toContain("nopan");
    expect(cls(container, "a")).toContain("draggable");
    await release(win);
  });

  it("holds every object still for a press on empty canvas, so that press pans", async () => {
    const { container, win } = await mount();
    const pane = container.querySelector(".react-flow__pane")!;
    expect(pane).toBeTruthy();
    await press(win, pane);
    // Every object gives the pane the drag, and none of them counts as selected by a pan.
    for (const id of ["a", "b"]) expect(cls(container, id)).not.toContain("nopan");
    await release(win);
    for (const id of ["a", "b"]) expect(cls(container, id)).toContain("nopan");
  });

  it("never drags on a modifier press, which is a multi-select", async () => {
    const { container, win } = await mount();
    await press(win, container.querySelector('[data-id="a"]')!, { shiftKey: true });
    expect(cls(container, "a")).not.toContain("nopan");
    await release(win);
  });

  it("keeps multi-selected nodes draggable in the hand tool when pressing the selection box", async () => {
    const { container, win, useStore } = await mount();
    await act(async () => {
      useStore.setState((st) => ({
        tool: "select",
        nodes: [
          ...st.nodes.map((n) => ({ ...n, selected: true })),
          { id: "c", type: "model", position: { x: 1000, y: 0 }, width: 300, height: 400, selected: false, data: { modelId: "a2e-image", params: {}, manual: {} } } as any,
        ],
      }));
    });
    await act(async () => {
      useStore.setState({ tool: "hand" });
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });

    // ReactFlow mounts `.react-flow__nodesselection-rect` when nodesSelectionActive is true; simulate
    // pressing on it directly as a user does after box-selecting in Select tool and switching to Hand.
    let selRect = container.querySelector(".react-flow__nodesselection-rect");
    if (!selRect) {
      const selBox = win.document.createElement("div");
      selBox.className = "react-flow__nodesselection nopan";
      selRect = win.document.createElement("div");
      selRect.className = "react-flow__nodesselection-rect";
      selBox.appendChild(selRect);
      container.querySelector(".react-flow")!.appendChild(selBox);
    }

    await press(win, selRect);
    expect(cls(container, "a")).toContain("nopan");
    expect(cls(container, "a")).toContain("draggable");
    expect(cls(container, "b")).toContain("nopan");
    expect(cls(container, "b")).toContain("draggable");
    expect(cls(container, "c")).not.toContain("nopan");
    expect(cls(container, "c")).not.toContain("draggable");

    // Releasing on the selection rect must preserve the multi-selection.
    await release(win);
    expect(useStore.getState().nodes.find((n) => n.id === "a")!.selected).toBe(true);
    expect(useStore.getState().nodes.find((n) => n.id === "b")!.selected).toBe(true);
  });
});
