import { describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { makeNode, model, useStore } from "./helpers";

function wait(ms: number) { return new Promise((resolve) => setTimeout(resolve, ms)); }

describe("compiled prompt in the Inspector", () => {
  it("shows the exact assembled text and refreshes when an upstream prompt changes", async () => {
    useStore.getState().load({ name: "prompt-preview", nodes: [], edges: [] } as any, { force: true });
    const target = model("happy-wan");
    const source = makeNode("prompt", { x: -400, y: 0 });
    source.data.text = "A single red rose.";
    useStore.getState().addNode(source);
    useStore.getState().connect({ source: source.id, target: target.id, sourceHandle: null, targetHandle: "prompt" } as any);
    useStore.setState((s: any) => ({ nodes: s.nodes.map((n: any) => ({ ...n, selected: n.id === target.id })) }));
    useStore.getState().setPanel({ open: true, tab: "inspect" } as any);

    const { RightPanel } = await import("../src/components/RightPanel");
    const dom = new JSDOM("<div id='root'></div>", { pretendToBeVisual: true });
    const g = globalThis as any;
    g.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
    g.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
    g.ResizeObserver = (dom.window as any).ResizeObserver ?? class { observe() {} unobserve() {} disconnect() {} };
    g.IS_REACT_ACT_ENVIRONMENT = true;
    const container = dom.window.document.getElementById("root")!;
    const root = createRoot(container);

    await act(async () => { root.render(createElement(RightPanel)); });
    await act(async () => { await wait(350); });
    expect(container.textContent).toContain("Compiled text");
    expect(container.textContent).toContain("A single red rose.");
    expect(container.textContent).toContain("input.prompt");

    await act(async () => { useStore.getState().updateData(source.id, { text: "A rose on white linen." }); });
    await act(async () => { await wait(350); });
    expect(container.textContent).toContain("A rose on white linen.");
    expect(container.textContent).not.toContain("A single red rose.");
    await act(async () => { root.unmount(); });
    dom.window.close();
  });
});
