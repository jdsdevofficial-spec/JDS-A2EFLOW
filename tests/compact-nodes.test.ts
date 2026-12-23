import { describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { ReactFlowProvider } from "@xyflow/react";
import { JSDOM } from "jsdom";

/**
 * Editorial review #2 — compact canvas, settings in the side inspector.
 *
 * - Library-added model nodes land as their compact strip (model, ports,
 *   status, cost, run) instead of a fully expanded settings board.
 * - The canvas defaults to compact (hints hidden).
 * - The strip never hides what blocks a run: required-input marks and the
 *   error box stay visible when collapsed.
 * - Double-click opens the node's settings in the side inspector; the header
 *   keeps collapse/expand and does not double-fire.
 * - ParamFields puts the model's settings in the inspector itself.
 */

async function mountNode(node: any, runtime: Record<string, any> = {}) {
  const { useStore } = await import("../src/lib/store");
  const { ModelNode } = await import("../src/components/ModelNode");
  // load() rebuilds `runtime` from the workflow — set the runtime AFTER it.
  useStore.getState().load({ name: "t", nodes: [node], edges: [] } as any, { force: true });
  useStore.getState().set({ panel: { open: false, tab: "inspect" }, runtime } as any);

  const dom = new JSDOM("<div id='root'></div>", { url: "http://localhost/", pretendToBeVisual: true });
  const g = globalThis as any;
  g.window = dom.window;
  g.document = dom.window.document;
  g.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
  g.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
  g.ResizeObserver = (dom.window as any).ResizeObserver ?? class { observe() {} unobserve() {} disconnect() {} };
  g.IS_REACT_ACT_ENVIRONMENT = true;
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  await act(async () => {
    root.render(
      createElement(
        ReactFlowProvider,
        null,
        createElement(ModelNode as any, {
          id: node.id,
          data: node.data,
          selected: false,
          type: node.type,
          dragging: false,
          zIndex: 1,
          isConnectable: true,
          positionAbsoluteX: 0,
          positionAbsoluteY: 0,
        } as any),
      ),
    );
  });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  return {
    dom,
    container,
    useStore,
    text: container.textContent ?? "",
    dblclick(el: Element) {
      return act(async () => {
        el.dispatchEvent(new dom.window.MouseEvent("dblclick", { bubbles: true }));
        await new Promise((r) => setTimeout(r, 10));
      });
    },
    async unmount() { await act(async () => { root.unmount(); }); },
  };
}

describe("library additions land compact", () => {
  it("collapses a model node on add, and leaves prompt/media nodes open", async () => {
    const { buildLibraryNode } = await import("../src/lib/libraryAdd");
    const model = buildLibraryNode({ type: "model", modelId: "a2e-image" }, { x: 0, y: 0 }, 340);
    expect(model.data.collapsed).toBe(true);
    // Prompt and media nodes are small and directly usable — collapsing them
    // would hide the very box you type into.
    const prompt = buildLibraryNode({ type: "prompt" }, { x: 0, y: 0 }, 340);
    expect(prompt.data.collapsed).toBeFalsy();
    const media = buildLibraryNode({ type: "media", media: "image" }, { x: 0, y: 0 }, 340);
    expect(media.data.collapsed).toBeFalsy();
  });

  it("defaults the canvas itself to compact (hints hidden)", async () => {
    const { defaultSettings } = await import("../src/lib/store");
    expect(defaultSettings.compact).toBe(true);
  });
});

describe("the compact strip never hides what blocks a run", () => {
  it("shows the selected API gateway on the node and updates it when a profile is assigned", async () => {
    const m = await mountNode({
      id: "m-provider",
      type: "model",
      position: { x: 0, y: 0 },
      data: { modelId: "a2e-image", params: {}, manual: {}, collapsed: false },
    });
    expect(m.text).toContain("Powered by · cheap.dev");
    expect(m.container.querySelector(".a2e-node-title-row [data-provider-tag]")).not.toBeNull();

    const { saveKeyProfile } = await import("../src/lib/keyProfiles");
    const profile = saveKeyProfile({ name: "A2E image", baseUrl: "https://api.a2e.ai", apiKey: "test-key" });
    await act(async () => { m.useStore.getState().updateData("m-provider", { apiKeyProfileId: profile.id }); });
    expect(m.container.textContent).toContain("Powered by · a2e.ai");

    await act(async () => { m.useStore.getState().updateData("m-provider", { apiKeyProfileId: "removed-profile" }); });
    expect(m.container.textContent).toContain("API profile missing");
    expect(m.container.textContent).not.toContain("Powered by · cheap.dev");
    await m.unmount();
  });

  it("keeps the required-input mark, the error box, status, cost, and Run visible when collapsed", async () => {
    const m = await mountNode(
      {
        id: "m1",
        type: "model",
        position: { x: 0, y: 0 },
        // a2e-video requires an image input (red *) and a prompt.
        data: { modelId: "a2e-video", params: {}, manual: {}, collapsed: true },
      },
      { m1: { status: "error", error: "Task failed: provider rejected the request", quote: 0.5 } },
    );
    // Required input mark (image min 1) — visible without expanding.
    expect(m.text).toContain("*");
    // The blocking error itself, with its retry control.
    expect(m.text).toContain("provider rejected the request");
    // Status/cost/run: the four things the review says a strip must carry.
    expect(m.text).toContain("≈ $0.50");
    expect(m.text).toContain("Run");
    await m.unmount();
  });
});

describe("double-click opens settings in the side inspector", () => {
  it("selects the node and opens the inspect panel — while the header still toggles collapse alone", async () => {
    const m = await mountNode({
      id: "m2",
      type: "model",
      position: { x: 0, y: 0 },
      data: { modelId: "a2e-image", params: {}, manual: {}, collapsed: false },
    });
    const shell = m.container.querySelector(".a2e-node")!;
    expect(shell).toBeTruthy();

    // Body double-click → inspector, node selected.
    await m.dblclick(shell);
    let S = m.useStore.getState();
    expect(S.panel.open).toBe(true);
    expect(S.panel.tab).toBe("inspect");
    expect(S.nodes.find((n: any) => n.id === "m2")?.selected).toBe(true);

    // Reset, then header double-click → collapse only, panel untouched.
    S.set({ panel: { open: false, tab: "inspect" } } as any);
    const header = shell.querySelector(".a2e-node-header")!;
    await m.dblclick(header);
    S = m.useStore.getState();
    expect(S.nodes.find((n: any) => n.id === "m2")?.data.collapsed).toBe(true);
    expect(S.panel.open).toBe(false);

    await m.unmount();
  });

  it("ignores double-clicks on the node's own controls", async () => {
    const m = await mountNode({
      id: "m3",
      type: "model",
      position: { x: 0, y: 0 },
      data: { modelId: "a2e-image", params: {}, manual: {}, collapsed: false },
    });
    const runBtn = [...m.container.querySelectorAll("button")].find((b) => /Run/.test(b.textContent ?? ""))!;
    await m.dblclick(runBtn);
    expect(m.useStore.getState().panel.open).toBe(false);
    await m.unmount();
  });
});

describe("ParamFields puts model settings in the inspector", () => {
  it("renders the model's fields and applies an edit through updateParams", async () => {
    const { useStore, defaultSettings } = await import("../src/lib/store");
    const { ParamFields } = await import("../src/components/RightPanel");
    useStore.getState().load({
      name: "t",
      nodes: [{ id: "m4", type: "model", position: { x: 0, y: 0 }, data: { modelId: "a2e-image", params: {}, manual: {} } } as any],
      edges: [],
    } as any, { force: true });
    void defaultSettings;

    const dom = new JSDOM("<div id='root'></div>", { pretendToBeVisual: true });
    const g = globalThis as any;
    g.window = dom.window;
    g.document = dom.window.document;
    g.IS_REACT_ACT_ENVIRONMENT = true;
    const container = dom.window.document.getElementById("root")!;
    const root = createRoot(container);
    await act(async () => { root.render(createElement(ParamFields, { id: "m4" })); });

    expect(container.textContent).toContain("Settings");
    const controls = container.querySelectorAll("select, input");
    expect(controls.length).toBeGreaterThan(0);

    // An edit lands in the store's params — the panel really drives the node.
    const before = JSON.stringify(useStore.getState().nodes[0].data.params);
    const select = container.querySelector("select");
    if (select) {
      const opt = [...select.options].find((o) => o.value && o.value !== select.value);
      expect(opt).toBeTruthy();
      await act(async () => {
        select.value = opt!.value;
        select.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
      });
      const after = JSON.stringify(useStore.getState().nodes[0].data.params);
      expect(after).not.toBe(before);
    }

    await act(async () => { root.unmount(); });
  });
});
