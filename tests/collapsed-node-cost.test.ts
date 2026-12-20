import { describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { ReactFlowProvider } from "@xyflow/react";
import { JSDOM } from "jsdom";

async function mountNode(Component: any, node: any, runtime: Record<string, any> = {}) {
  const { useStore } = await import("../src/lib/store");
  useStore.getState().load({ name: "t", nodes: [node], edges: [] } as any, { force: true });
  useStore.getState().set({ runtime });

  const dom = new JSDOM("<div id='root'></div>", { pretendToBeVisual: true });
  const g = globalThis as any;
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
        createElement(Component as any, {
          id: node.id,
          data: node.data,
          selected: true,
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
    text: container.textContent ?? "",
    html: container.innerHTML,
    useStore,
    async unmount() { await act(async () => { root.unmount(); }); },
  };
}

describe("collapsed nodes", () => {
  it("keeps live USD cost, billing basis, and Run button visible on a collapsed ModelNode", async () => {
    const { ModelNode } = await import("../src/components/ModelNode");
    const m = await mountNode(
      ModelNode,
      { id: "m1", type: "model", position: { x: 0, y: 0 }, data: { modelId: "a2e-image", params: { model_type: "a2e-v3" }, manual: {}, collapsed: true } },
      { m1: { status: "idle", quote: 0.25, quoteBasis: "$0.25 / use × 1 use" } },
    );
    expect(m.text).toContain("≈ $0.25 · live");
    expect(m.text).toContain("$0.25 / use × 1 use");
    expect(m.text).toContain("Run");
    // Parameter grid is hidden when collapsed, and only horizontal resize remains.
    expect(m.text).not.toContain("Advanced");
    expect(m.html.split("react-flow__resize-control").length - 1).toBe(1);
    await m.unmount();
  });

  it("keeps the retry cost badge visible on a collapsed ModelNode when quoting failed", async () => {
    const { ModelNode } = await import("../src/components/ModelNode");
    const m = await mountNode(
      ModelNode,
      { id: "m2", type: "model", position: { x: 0, y: 0 }, data: { modelId: "grok-image", params: {}, manual: {}, collapsed: true } },
      { m2: { status: "idle", quote: null, quoteError: "No USD catalog price" } },
    );
    expect(m.text).toContain("No price · retry");
    await m.unmount();

    const inv = await mountNode(
      ModelNode,
      { id: "m2a", type: "model", position: { x: 0, y: 0 }, data: { modelId: "a2e-video", params: {}, manual: {}, collapsed: true } },
      { m2a: { status: "idle", quote: null, quoteError: "Start image: needs at least 1, has 0.", quoteStatus: "invalid" } },
    );
    expect(inv.text).toContain("Needs input");
    await inv.unmount();

    const unp = await mountNode(
      ModelNode,
      { id: "m2b", type: "model", position: { x: 0, y: 0 }, data: { modelId: "a2e-video", params: {}, manual: {}, collapsed: true } },
      { m2b: { status: "idle", quote: null, quoteError: "No separate Reference rate.", quoteStatus: "unpriced" } },
    );
    expect(unp.text).toContain("No live rate");
    await unp.unmount();

    const err = await mountNode(
      ModelNode,
      { id: "m2c", type: "model", position: { x: 0, y: 0 }, data: { modelId: "a2e-video", params: {}, manual: {}, collapsed: true } },
      { m2c: { status: "idle", quote: null, quoteError: "Live USD catalog unavailable", quoteStatus: "error" } },
    );
    expect(err.text).toContain("Retry price");
    await err.unmount();
  });

  it("hides a stale quote and billing basis when an assigned key profile was deleted", async () => {
    const { ModelNode } = await import("../src/components/ModelNode");
    const m = await mountNode(
      ModelNode,
      { id: "missing-profile-node", type: "model", position: { x: 0, y: 0 }, data: { modelId: "a2e-image", params: {}, manual: {}, collapsed: true, apiKeyProfileId: "deleted-profile" } },
      { "missing-profile-node": { status: "idle", quote: 42, quoteUnit: "credits", quoteBasis: "A2E published price · image v3" } },
    );
    expect(m.text).toContain("Key profile missing");
    expect(m.text).not.toContain("≈ 42 credits");
    expect(m.text).not.toContain("A2E published price · image v3");
    await m.unmount();
  });

  it("hides the CharacterNode body when collapsed and shows it when expanded", async () => {
    const { CharacterNode } = await import("../src/components/CharacterNode");
    const collapsed = await mountNode(
      CharacterNode,
      { id: "c1", type: "character", position: { x: 0, y: 0 }, data: { title: "Hero", description: "Blue coat", items: [], collapsed: true } },
    );
    expect(collapsed.text).not.toContain("Identity description");
    await collapsed.unmount();

    const expanded = await mountNode(
      CharacterNode,
      { id: "c1", type: "character", position: { x: 0, y: 0 }, data: { title: "Hero", description: "Blue coat", items: [], collapsed: false } },
    );
    expect(expanded.text).toContain("Identity description");
    await expanded.unmount();
  });

  it("toggles collapse when double-clicking the node header, but ignores the title input", async () => {
    const { ModelNode } = await import("../src/components/ModelNode");
    const m = await mountNode(
      ModelNode,
      { id: "m3", type: "model", position: { x: 0, y: 0 }, data: { modelId: "a2e-image", params: {}, manual: {}, collapsed: false } },
    );
    const input = m.container.querySelector("input")!;
    await act(async () => {
      input.dispatchEvent(new m.dom.window.MouseEvent("dblclick", { bubbles: true }));
    });
    expect(m.useStore.getState().nodes.find((n) => n.id === "m3")?.data.collapsed).toBe(false);

    const header = input.parentElement!.parentElement!;
    await act(async () => {
      header.dispatchEvent(new m.dom.window.MouseEvent("dblclick", { bubbles: true }));
    });
    expect(m.useStore.getState().nodes.find((n) => n.id === "m3")?.data.collapsed).toBe(true);
    await m.unmount();
  });
});
