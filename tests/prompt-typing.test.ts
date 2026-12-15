/**
 * Pin for the "type one letter, caret jumps to the end" bug (xyflow #5504).
 *
 * ReactFlow syncs the `nodes` prop into its internal store in an effect, so a node component
 * can re-render — from any other subscription — with a `data` prop one keystroke stale. A
 * controlled text input bound to that prop rewrites the DOM on the stale render and throws
 * the caret to the end of the line (and kills IME composition the same way).
 *
 * The invariant these tests pin: every text input inside a flow node reads the LIVE store.
 * Each component is rendered with a deliberately STALE `data` prop while the store holds the
 * fresh text — the textarea must show the store's value, never the prop's. That is exactly
 * the render that used to clobber the caret.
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
g.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
g.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);

import { useStore } from "../src/lib/store";
import { PromptNode, NoteNode } from "../src/components/InputNodes";
import { ParserNode } from "../src/components/ParserNode";
import { ModelNode } from "../src/components/ModelNode";
import { getDef } from "../src/lib/registry";

async function mount(el: any) {
  const container = dom.window.document.createElement("div");
  dom.window.document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(createElement(ReactFlowProvider, null, el));
  });
  return container;
}

function seedNode(n: any) {
  useStore.setState({
    nodes: [n] as any,
    edges: [],
    runtime: {},
  } as any);
}

describe("caret-safe typing", () => {
  it("keystrokes keep the value and caret through unrelated re-renders", async () => {
    seedNode({ id: "p1", type: "prompt", position: { x: 0, y: 0 }, data: { text: "hello world" } });
    const c = await mount(createElement(PromptNode as any, { id: "p1", data: { text: "hello world" }, selected: false }));
    const ta = c.querySelector("textarea")!;
    ta.focus();
    // A keystroke exactly as the browser does it: mutate + caret, then the input event.
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, "value")!.set!;
    setter.call(ta, "hello X world");
    ta.setSelectionRange(7, 7);
    await act(async () => {
      ta.dispatchEvent(new (dom.window as any).InputEvent("input", { bubbles: true }));
    });
    expect(useStore.getState().nodes[0].data.text).toBe("hello X world");
    expect(ta.value).toBe("hello X world");
    expect(ta.selectionStart).toBe(7);
    // Unrelated churn must not rewrite the DOM or move the caret.
    await act(async () => {
      useStore.getState().updateData("p1", { title: "renamed" }, "title:p1");
    });
    expect(ta.value).toBe("hello X world");
    expect(ta.selectionStart).toBe(7);
  });

  it("external store changes land when blurred, never while typing", async () => {
    seedNode({ id: "p1", type: "prompt", position: { x: 0, y: 0 }, data: { text: "one" } });
    const c = await mount(createElement(PromptNode as any, { id: "p1", data: { text: "one" }, selected: false }));
    const ta = c.querySelector("textarea")!;
    // Blurred: an external change (undo/redo, enhance, load) must reach the DOM.
    await act(async () => {
      useStore.getState().updateData("p1", { text: "two" }, "text:p1");
    });
    expect(ta.value).toBe("two");
    // Focused: the DOM is the user's — an external write must not clobber their caret.
    ta.focus();
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, "value")!.set!;
    setter.call(ta, "two (editing)");
    ta.setSelectionRange(3, 3);
    await act(async () => {
      useStore.getState().updateData("p1", { text: "external" }, "text:p1");
    });
    expect(ta.value).toBe("two (editing)");
    expect(ta.selectionStart).toBe(3);
    // On blur the input reconciles with the store.
    ta.blur();
    expect(ta.value).toBe("external");
  });
});

describe("text inputs read the live store, never the stale data prop", () => {
  it("PromptNode textarea: stale prop must not clobber the value", async () => {
    seedNode({ id: "p1", type: "prompt", position: { x: 0, y: 0 }, data: { text: "fresh store text" } });
    const c = await mount(createElement(PromptNode as any, { id: "p1", data: { text: "STALE PROP" }, selected: false }));
    const ta = c.querySelector("textarea")!;
    expect(ta.value).toBe("fresh store text");
  });

  it("NoteNode textarea: stale prop must not clobber the value", async () => {
    seedNode({ id: "n1", type: "note", position: { x: 0, y: 0 }, data: { text: "fresh note" } });
    const c = await mount(createElement(NoteNode as any, { id: "n1", data: { text: "STALE PROP" }, selected: false }));
    const ta = c.querySelector("textarea")!;
    expect(ta.value).toBe("fresh note");
  });

  it("ParserNode textarea: stale prop must not clobber the value", async () => {
    seedNode({ id: "pa1", type: "parser", position: { x: 0, y: 0 }, data: { text: "fresh parser text" } });
    const c = await mount(createElement(ParserNode as any, { id: "pa1", data: { text: "STALE PROP" }, selected: false }));
    const ta = c.querySelector("textarea")!;
    expect(ta.value).toBe("fresh parser text");
  });

  it("model prompt port textarea: stale prop must not clobber the value", async () => {
    const def = getDef("a2e-video")!;
    seedNode({
      id: "m1",
      type: "model",
      position: { x: 0, y: 0 },
      data: { modelId: def.id, params: { prompt: "fresh model prompt" } },
    });
    const c = await mount(
      createElement(ModelNode as any, {
        id: "m1",
        data: { modelId: def.id, params: { prompt: "STALE PROP" } },
        selected: false,
      }),
    );
    const ta = Array.from(c.querySelectorAll("textarea")).find((t) => (t as HTMLTextAreaElement).value.includes("fresh")) as HTMLTextAreaElement;
    expect(ta?.value).toBe("fresh model prompt");
  });
});
