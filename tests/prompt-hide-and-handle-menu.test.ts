/**
 * Verifies:
 * 1. `+ Nodes` buttons are removed from ModelNode, PromptNode, and ParserNode.
 * 2. Connecting a prompt node to a model hides that model's inline prompt input
 *    (and Enhance button) while keeping the connected chip, limit counter, and
 *    a minimal indicator if local text was already typed before connecting.
 * 3. HandleConnectMenu lists compatible nodes for both input (target) and
 *    output (source) handles, toggles connections live, and shows swap / empty states.
 */
import { describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { ReactFlowProvider } from "@xyflow/react";

const dom = new JSDOM("<div id='root'></div>", { pretendToBeVisual: true, url: "http://localhost/" });
const g = globalThis as any;
g.window = dom.window;
g.document = dom.window.document;
Object.defineProperty(g, "navigator", { value: dom.window.navigator, configurable: true });
g.HTMLElement = dom.window.HTMLElement;
g.Element = dom.window.Element;
g.Event = dom.window.Event;
g.MouseEvent = dom.window.MouseEvent;
g.ResizeObserver = (dom.window as any).ResizeObserver ?? class { observe() {} unobserve() {} disconnect() {} };
g.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
g.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
g.IS_REACT_ACT_ENVIRONMENT = true;

import { useStore } from "../src/lib/store";
import { ModelNode } from "../src/components/ModelNode";
import { PromptNode } from "../src/components/InputNodes";
import { ParserNode } from "../src/components/ParserNode";
import { HandleConnectMenu } from "../src/components/HandleConnectMenu";

async function mount(el: any) {
  const container = dom.window.document.createElement("div");
  dom.window.document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(createElement(ReactFlowProvider, null, el));
  });
  return {
    container,
    text: () => container.textContent ?? "",
    unmount: async () => {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

describe("no + Nodes button anywhere on ports", () => {
  it("ModelNode, PromptNode, and ParserNode omit the + Nodes button", async () => {
    useStore.setState({
      nodes: [
        { id: "m1", type: "model", position: { x: 0, y: 0 }, data: { modelId: "wan-2.6", params: {}, manual: {} } },
        { id: "p1", type: "prompt", position: { x: 0, y: 0 }, data: { text: "hello" } },
        { id: "pa1", type: "parser", position: { x: 0, y: 0 }, data: { text: "one\ntwo", parse: {} } },
      ] as any,
      edges: [],
      runtime: {},
    } as any);

    const hasNodesButton = (container: HTMLElement) =>
      Array.from(container.querySelectorAll("button")).some((b) => /\bNodes\b/.test(b.textContent ?? ""));

    const m = await mount(createElement(ModelNode as any, { id: "m1", data: { modelId: "wan-2.6", params: {} }, selected: false }));
    expect(hasNodesButton(m.container)).toBe(false);
    await m.unmount();

    const p = await mount(createElement(PromptNode as any, { id: "p1", data: { text: "hello" }, selected: false }));
    expect(hasNodesButton(p.container)).toBe(false);
    await p.unmount();

    const pa = await mount(createElement(ParserNode as any, { id: "pa1", data: { text: "one\ntwo" }, selected: false }));
    expect(hasNodesButton(pa.container)).toBe(false);
    await pa.unmount();
  });
});

describe("hiding model prompt input when a prompt node is connected", () => {
  it("hides the inline textarea and Enhance button when connected, and restores them on disconnect", async () => {
    useStore.setState({
      nodes: [
        { id: "p1", type: "prompt", position: { x: 0, y: 0 }, data: { text: "a red fox in snow" } },
        { id: "m1", type: "model", position: { x: 300, y: 0 }, data: { modelId: "wan-2.6", params: { prompt: "" }, manual: {} } },
      ] as any,
      edges: [],
      runtime: {},
    } as any);

    const view = await mount(createElement(ModelNode as any, { id: "m1", data: { modelId: "wan-2.6", params: { prompt: "" } }, selected: false }));
    expect(view.container.querySelectorAll("textarea").length).toBe(1);
    expect(view.text()).toContain("Enhance");

    await act(async () => {
      useStore.getState().connect({ source: "p1", sourceHandle: "out", target: "m1", targetHandle: "prompt" });
    });

    expect(view.container.querySelectorAll("textarea").length).toBe(0);
    expect(view.text()).not.toContain("Enhance");
    expect(view.text()).toContain("Prompt");
    // Limit counter stays visible even while the inline box is hidden.
    expect(view.text()).toContain("17 / 1,000");

    // Disconnect restores the inline textarea immediately.
    const eid = useStore.getState().edges[0].id;
    await act(async () => {
      useStore.getState().deleteEdge(eid);
    });
    expect(view.container.querySelectorAll("textarea").length).toBe(1);
    expect(view.text()).toContain("Enhance");
    await view.unmount();
  });

  it("surfaces a compact Clear hint when local prompt text remains under a connected wire", async () => {
    useStore.setState({
      nodes: [
        { id: "p1", type: "prompt", position: { x: 0, y: 0 }, data: { text: "wire text" } },
        { id: "m1", type: "model", position: { x: 300, y: 0 }, data: { modelId: "wan-2.6", params: { prompt: "local note" }, manual: {} } },
      ] as any,
      edges: [{ id: "e1", source: "p1", sourceHandle: "out", target: "m1", targetHandle: "prompt" }] as any,
      runtime: {},
    } as any);

    const view = await mount(createElement(ModelNode as any, { id: "m1", data: { modelId: "wan-2.6", params: { prompt: "local note" } }, selected: false }));
    expect(view.container.querySelectorAll("textarea").length).toBe(0);
    expect(view.text()).toContain("+10 local chars appended");

    const clearBtn = Array.from(view.container.querySelectorAll("button")).find((b) => b.textContent?.trim() === "Clear")!;
    expect(clearBtn).toBeTruthy();
    await act(async () => {
      clearBtn.click();
    });
    expect((useStore.getState().nodes.find((n) => n.id === "m1")!.data.params as any).prompt).toBe("");
    expect(view.text()).not.toContain("local chars appended");
    await view.unmount();
  });

  it("transfers model prompt text to an empty Prompt node on connect (and clears the model box)", async () => {
    useStore.setState({
      nodes: [
        { id: "p1", type: "prompt", position: { x: 0, y: 0 }, data: { text: "" } },
        { id: "m1", type: "model", position: { x: 300, y: 0 }, data: { modelId: "wan-2.6", params: { prompt: "a fox in neon rain" }, manual: {} } },
      ] as any,
      edges: [],
      past: [],
      future: [],
      runtime: {},
    } as any);

    const pView = await mount(createElement(PromptNode as any, { id: "p1", data: { text: "" }, selected: false }));
    const mView = await mount(createElement(ModelNode as any, { id: "m1", data: { modelId: "wan-2.6", params: { prompt: "a fox in neon rain" } }, selected: false }));

    await act(async () => {
      useStore.getState().connect({ source: "p1", sourceHandle: "out", target: "m1", targetHandle: "prompt" });
    });

    const pNode = useStore.getState().nodes.find((n) => n.id === "p1")!;
    const mNode = useStore.getState().nodes.find((n) => n.id === "m1")!;
    expect(pNode.data.text).toBe("a fox in neon rain");
    expect((mNode.data.params as any).prompt).toBe("");
    expect(pView.container.querySelector("textarea")!.value).toBe("a fox in neon rain");
    expect(mView.container.querySelectorAll("textarea").length).toBe(0);
    expect(mView.text()).not.toContain("local chars appended");

    // Undo restores both nodes and removes the wire in one step.
    await act(async () => {
      useStore.getState().undo();
    });
    expect(useStore.getState().nodes.find((n) => n.id === "p1")!.data.text).toBe("");
    expect((useStore.getState().nodes.find((n) => n.id === "m1")!.data.params as any).prompt).toBe("a fox in neon rain");
    expect(useStore.getState().edges).toHaveLength(0);

    await pView.unmount();
    await mView.unmount();
  });

  it("appends model prompt text when the Prompt node already has text, and deduplicates exact matches", async () => {
    useStore.setState({
      nodes: [
        { id: "p1", type: "prompt", position: { x: 0, y: 0 }, data: { text: "cinematic lighting" } },
        { id: "m1", type: "model", position: { x: 300, y: 0 }, data: { modelId: "wan-2.6", params: { prompt: "a cat jumping" }, manual: {} } },
      ] as any,
      edges: [],
      runtime: {},
    } as any);

    await act(async () => {
      useStore.getState().connect({ source: "p1", sourceHandle: "out", target: "m1", targetHandle: "prompt" });
    });
    expect(useStore.getState().nodes.find((n) => n.id === "p1")!.data.text).toBe("cinematic lighting\na cat jumping");
    expect((useStore.getState().nodes.find((n) => n.id === "m1")!.data.params as any).prompt).toBe("");

    // Exact match does not double the prompt text.
    useStore.setState({
      nodes: [
        { id: "p2", type: "prompt", position: { x: 0, y: 0 }, data: { text: "same line" } },
        { id: "m2", type: "model", position: { x: 300, y: 0 }, data: { modelId: "wan-2.6", params: { prompt: "same line" }, manual: {} } },
      ] as any,
      edges: [],
      runtime: {},
    } as any);
    await act(async () => {
      useStore.getState().connect({ source: "p2", sourceHandle: "out", target: "m2", targetHandle: "prompt" });
    });
    expect(useStore.getState().nodes.find((n) => n.id === "p2")!.data.text).toBe("same line");
    expect((useStore.getState().nodes.find((n) => n.id === "m2")!.data.params as any).prompt).toBe("");
  });

  it("does not clear model text when connecting a Parser node", async () => {
    useStore.setState({
      nodes: [
        { id: "pa1", type: "parser", position: { x: 0, y: 0 }, data: { text: "shot one\nshot two", parse: {} } },
        { id: "m1", type: "model", position: { x: 300, y: 0 }, data: { modelId: "wan-2.6", params: { prompt: "keep me" }, manual: {} } },
      ] as any,
      edges: [],
      runtime: {},
    } as any);

    await act(async () => {
      useStore.getState().connect({ source: "pa1", sourceHandle: "out-0", target: "m1", targetHandle: "prompt" });
    });
    expect(useStore.getState().nodes.find((n) => n.id === "pa1")!.data.text).toBe("shot one\nshot two");
    expect((useStore.getState().nodes.find((n) => n.id === "m1")!.data.params as any).prompt).toBe("keep me");
  });
});

describe("HandleConnectMenu", () => {
  it("lists compatible sources on target handle double-click and toggles connection live", async () => {
    useStore.setState({
      nodes: [
        { id: "p1", type: "prompt", position: { x: 0, y: 0 }, data: { title: "Hero prompt", text: "cat" } },
        { id: "img1", type: "media", position: { x: 0, y: 200 }, data: { media: "image", items: [] } },
        { id: "m1", type: "model", position: { x: 300, y: 0 }, data: { modelId: "wan-2.6", params: {}, manual: {} } },
      ] as any,
      edges: [],
      runtime: {},
    } as any);

    const view = await mount(
      createElement(HandleConnectMenu, {
        menu: { x: 300, y: 120, nodeId: "m1", handleId: "prompt", kind: "target" },
        onClose: () => {},
      }),
    );

    expect(view.text()).toContain("Hero prompt");
    expect(view.text()).not.toContain("Image set");

    const btn = Array.from(view.container.querySelectorAll("button")).find((b) => b.textContent?.includes("Hero prompt"))!;
    await act(async () => { btn.click(); });
    expect(useStore.getState().edges).toHaveLength(1);
    expect(useStore.getState().edges[0]).toMatchObject({ source: "p1", target: "m1", targetHandle: "prompt" });

    // Clicking again disconnects.
    await act(async () => { btn.click(); });
    expect(useStore.getState().edges).toHaveLength(0);
    await view.unmount();
  });

  it("lists compatible targets and ports on source handle double-click and flags swap", async () => {
    useStore.setState({
      nodes: [
        { id: "p1", type: "prompt", position: { x: 0, y: 0 }, data: { title: "Old prompt", text: "old" } },
        { id: "p2", type: "prompt", position: { x: 0, y: 120 }, data: { title: "New prompt", text: "new" } },
        { id: "m1", type: "model", position: { x: 300, y: 0 }, data: { modelId: "wan-2.6", params: {}, manual: {} } },
        { id: "img1", type: "media", position: { x: 300, y: 200 }, data: { media: "image", items: [] } },
      ] as any,
      edges: [{ id: "e-old", source: "p1", sourceHandle: "out", target: "m1", targetHandle: "prompt" }] as any,
      runtime: {},
    } as any);

    const view = await mount(
      createElement(HandleConnectMenu, {
        menu: { x: 180, y: 120, nodeId: "p2", handleId: "out", kind: "source" },
        onClose: () => {},
      }),
    );

    expect(view.text()).toContain("Wan 2.6");
    expect(view.text()).toContain("Prompt");
    expect(view.text()).toContain("swap");
    expect(view.text()).not.toContain("Image set");

    const btn = Array.from(view.container.querySelectorAll("button")).find((b) => b.textContent?.includes("Wan 2.6") && b.textContent?.includes("Prompt"))!;
    await act(async () => { btn.click(); });
    expect(useStore.getState().edges).toHaveLength(1);
    expect(useStore.getState().edges[0]).toMatchObject({ source: "p2", target: "m1", targetHandle: "prompt" });
    await view.unmount();
  });

  it("shows empty state with Add node action when no compatible node exists", async () => {
    useStore.setState({
      nodes: [{ id: "m1", type: "model", position: { x: 0, y: 0 }, data: { modelId: "wan-2.6", params: {}, manual: {} } }] as any,
      edges: [],
      runtime: {},
    } as any);

    const view = await mount(
      createElement(HandleConnectMenu, {
        menu: { x: 100, y: 100, nodeId: "m1", handleId: "prompt", kind: "target" },
        onClose: () => {},
      }),
    );
    expect(view.text()).toContain("No other node in this workflow outputs text.");
    expect(view.text()).toContain("Add node…");
    await view.unmount();
  });

  it("reports the hovered/focused target and clears on leave, filter, and unmount", async () => {
    useStore.setState({
      nodes: [
        { id: "p1", type: "prompt", position: { x: 0, y: 0 }, data: { title: "Prompt A", text: "a" } },
        { id: "m1", type: "model", position: { x: 300, y: 0 }, data: { modelId: "wan-2.6", params: {}, manual: {} } },
      ] as any,
      edges: [],
      runtime: {},
    } as any);

    const events: any[] = [];
    const view = await mount(
      createElement(HandleConnectMenu, {
        menu: { x: 180, y: 120, nodeId: "p1", handleId: "out", kind: "source" },
        onClose: () => {},
        onHoverTarget: (t) => events.push(t),
      }),
    );

    const btn = Array.from(view.container.querySelectorAll("button")).find((b) => b.textContent?.includes("Wan 2.6") && b.textContent?.includes("Prompt"))!;
    await act(async () => {
      btn.dispatchEvent(new dom.window.MouseEvent("mouseover", { bubbles: true }));
    });
    expect(events.at(-1)).toEqual({ nodeId: "m1", targetHandle: "prompt" });

    const list = view.container.querySelector(".max-h-48")!;
    await act(async () => {
      list.dispatchEvent(new dom.window.MouseEvent("mouseout", { bubbles: true, relatedTarget: view.container }));
    });
    expect(events.at(-1)).toBeNull();

    await act(async () => {
      btn.focus();
    });
    expect(events.at(-1)).toEqual({ nodeId: "m1", targetHandle: "prompt" });

    await view.unmount();
    expect(events.at(-1)).toBeNull();
  });
});
