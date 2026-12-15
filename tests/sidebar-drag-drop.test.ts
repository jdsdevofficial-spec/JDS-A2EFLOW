import { describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";

/**
 * Dragging a model out of the sidebar and onto the canvas, driven for real.
 *
 * `palette-drag.test.ts` pins the source contract (whole row draggable, MIME type on both
 * sides) — it is green while the interaction is reported broken in the browser. So the wiring
 * is exercised here end-to-end instead: mount Sidebar + Canvas, run the exact gesture a person
 * makes (press a row, drag, release over the canvas), and check the node actually lands.
 */

const dom = new JSDOM("<div id='root' style='width:1400px;height:900px'></div>", { pretendToBeVisual: true });
const g = globalThis as any;
g.window = dom.window;
g.document = dom.window.document;
Object.defineProperty(g, "navigator", { value: dom.window.navigator, configurable: true });
g.HTMLElement = dom.window.HTMLElement;
g.Element = dom.window.Element;
g.MouseEvent = dom.window.MouseEvent;
class FakeMatrix { m22 = 1; a = 1; b = 0; c = 0; d = 1; e = 0; f = 0; }
(dom.window as any).DOMMatrixReadOnly = FakeMatrix;
(dom.window as any).DOMMatrix = FakeMatrix;
g.DOMMatrixReadOnly = FakeMatrix;
g.DOMMatrix = FakeMatrix;
g.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
g.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
g.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
g.IS_REACT_ACT_ENVIRONMENT = true;

let live: { root: ReturnType<typeof createRoot>; container: HTMLElement } | null = null;

async function mount(initialNodes: any[] = []) {
  if (live) {
    await act(async () => { live!.root.unmount(); });
    live.container.remove();
    live = null;
  }
  const { useStore } = await import("../src/lib/store");
  const { Canvas } = await import("../src/components/Canvas");
  const { Sidebar } = await import("../src/components/Sidebar");
  const { ReactFlowProvider } = await import("@xyflow/react");
  useStore.getState().set({ sidebar: true, runtime: {}, settings: { ...useStore.getState().settings, background: "none", minimap: false, controls: false } } as any);
  useStore.getState().load({ name: "t", edges: [], nodes: initialNodes } as any, { force: true });

  const container = dom.window.document.createElement("div");
  container.id = "root";
  container.style.width = "1400px";
  container.style.height = "900px";
  dom.window.document.body.appendChild(container);
  const root = createRoot(container);
  live = { root, container };
  await act(async () => {
    root.render(createElement(ReactFlowProvider, null,
      createElement("div", { style: { display: "flex", width: "1400px", height: "900px" } },
        createElement(Sidebar),
        createElement("main", { style: { flex: 1 }, className: "relative min-w-0 flex-1" }, createElement(Canvas)),
      ),
    ));
  });
  await act(async () => { await new Promise((r) => setTimeout(r, 120)); });
  return { container, win: dom.window, useStore };
}

/** A minimal DataTransfer: records what the app sets, replays it on read. */
function fakeTransfer() {
  const data: Record<string, string> = {};
  return {
    data,
    effectAllowed: "",
    dropEffect: "",
    files: [] as any[],
    types: [] as string[],
    setData(k: string, v: string) { data[k] = v; this.types = Object.keys(data); },
    getData(k: string) { return data[k] ?? ""; },
  };
}

const dragEvent = (win: any, type: string, dt: any) => {
  const ev = new win.Event(type, { bubbles: true, cancelable: true });
  (ev as any).dataTransfer = dt;
  (ev as any).clientX = 700;
  (ev as any).clientY = 400;
  return ev;
};

describe("dragging a model from the sidebar onto the canvas", () => {
  it("press → drag → drop adds the node at the drop point", async () => {
    const { container, win, useStore } = await mount();
    const before = useStore.getState().nodes.length;

    // The row for "Image set" — a plain library row, the same code path as every model.
    const row = [...container.querySelectorAll("aside [draggable]")]
      .find((el) => (el.textContent ?? "").includes("Image set")) as HTMLElement | undefined;
    expect(row, "sidebar row must exist").toBeTruthy();

    // The gesture: press, then the browser starts a drag and the app puts its payload on it.
    const dt = fakeTransfer();
    await act(async () => {
      row!.dispatchEvent(new win.MouseEvent("mousedown", { bubbles: true, button: 0 }));
    });
    await act(async () => {
      row!.dispatchEvent(dragEvent(win, "dragstart", dt));
    });
    expect(dt.data["application/a2e-node"], "row must put its payload on the drag").toBeTruthy();

    // Release over the canvas: dragover must allow the drop, drop must add the node.
    const pane = container.querySelector(".react-flow")!;
    await act(async () => { pane.dispatchEvent(dragEvent(win, "dragover", dt)); });
    await act(async () => { pane.dispatchEvent(dragEvent(win, "drop", dt)); });

    const after = useStore.getState().nodes.length;
    expect(after, "drop must add a node").toBe(before + 1);
    const added = useStore.getState().nodes[useStore.getState().nodes.length - 1];
    expect(added.type).toBe("media");
  });

  it("adds a model node when a model row is dropped", async () => {
    const { container, win, useStore } = await mount();
    const before = useStore.getState().nodes.length;

    const row = [...container.querySelectorAll("aside [draggable]")]
      .find((el) => (el.getAttribute("title") ?? "").includes("drag onto the canvas")) as HTMLElement | undefined;
    expect(row, "a model row must exist").toBeTruthy();

    const dt = fakeTransfer();
    await act(async () => { row!.dispatchEvent(new win.MouseEvent("mousedown", { bubbles: true, button: 0 })); });
    await act(async () => { row!.dispatchEvent(dragEvent(win, "dragstart", dt)); });
    const pane = container.querySelector(".react-flow")!;
    await act(async () => { pane.dispatchEvent(dragEvent(win, "dragover", dt)); });
    await act(async () => { pane.dispatchEvent(dragEvent(win, "drop", dt)); });

    expect(useStore.getState().nodes.length).toBe(before + 1);
  });

  /**
   * The reported failure: a palette drop that lands ON a node dies silently.
   *
   * ModelNode's drop handler consumed every payload — `stopPropagation()` first, then an
   * early return for anything that was not a History URL — so the canvas never saw the
   * palette payload. On a canvas with nodes on it (all of them, after the first add) the
   * drop over a node added nothing at all.
   */
  it("adds the node even when the drop lands on top of an existing node", async () => {
    const { container, win, useStore } = await mount([{
      id: "a", type: "model", position: { x: 0, y: 0 }, width: 300, height: 400,
      data: { modelId: "a2e-image", params: {}, manual: {} },
    }]);
    const before = useStore.getState().nodes.length;

    const row = [...container.querySelectorAll("aside [draggable]")]
      .find((el) => (el.getAttribute("title") ?? "").includes("drag onto the canvas")) as HTMLElement | undefined;
    const dt = fakeTransfer();
    await act(async () => { row!.dispatchEvent(new win.MouseEvent("mousedown", { bubbles: true, button: 0 })); });
    await act(async () => { row!.dispatchEvent(dragEvent(win, "dragstart", dt)); });

    // Drop onto the node itself — its shell is what covers most of a busy canvas.
    const shell = container.querySelector('[data-id="a"] .a2e-node') as HTMLElement;
    expect(shell, "existing node must render").toBeTruthy();
    await act(async () => { shell.dispatchEvent(dragEvent(win, "dragover", dt)); });
    await act(async () => { shell.dispatchEvent(dragEvent(win, "drop", dt)); });

    expect(useStore.getState().nodes.length, "a palette drop over a node must not be swallowed").toBe(before + 1);
  });

  /**
   * A browser swallows `mouseup` for the gesture that became a drag, so the press state
   * must end with `dragend`. Without it every earlier node stays `draggable: false` after
   * a palette drop and cannot be moved until some later click happens to clear the press.
   */
  it("frees the canvas for moving again when the drag ends", async () => {
    const { container, win, useStore } = await mount([{
      id: "a", type: "model", position: { x: 0, y: 0 }, width: 300, height: 400,
      data: { modelId: "a2e-image", params: {}, manual: {} },
    }]);

    const row = [...container.querySelectorAll("aside [draggable]")]
      .find((el) => (el.getAttribute("title") ?? "").includes("drag onto the canvas")) as HTMLElement | undefined;
    const dt = fakeTransfer();
    await act(async () => { row!.dispatchEvent(new win.MouseEvent("mousedown", { bubbles: true, button: 0 })); });
    await act(async () => { row!.dispatchEvent(dragEvent(win, "dragstart", dt)); });
    const pane = container.querySelector(".react-flow")!;
    await act(async () => { pane.dispatchEvent(dragEvent(win, "dragover", dt)); });
    await act(async () => { pane.dispatchEvent(dragEvent(win, "drop", dt)); });
    // No mouseup: a real drag never delivers one.
    await act(async () => { row!.dispatchEvent(new win.Event("dragend", { bubbles: true })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });

    const cls = container.querySelector('[data-id="a"]')!.getAttribute("class") ?? "";
    // `nopan` is ReactFlow's marker on a draggable node: with the press ended, the node
    // must be movable again.
    expect(cls, "press must end with dragend so nodes are movable again").toContain("nopan");
    expect(useStore.getState().nodes.length).toBe(2);
  });
});
