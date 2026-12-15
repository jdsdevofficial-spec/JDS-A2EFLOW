import { describe, expect, it, beforeEach } from "vitest";
import { createElement } from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { ReactFlowProvider } from "@xyflow/react";
import { JSDOM } from "jsdom";

/**
 * A prompt parser publishes one output address per prompt, and connections are attached to those
 * addresses by id (`out-0`, `out-1`, …).
 *
 * Collapsing the node used to unmount every one of them, leaving only the node's header handle. The
 * connections still existed in the graph but had no handle on screen to attach to, so the canvas drew
 * no line — the wiring looked lost while it was perfectly intact. Rendered output is the only honest
 * check: the JSX guard that caused it was invisible to a source grep.
 *
 * These mount the component for real. Server-side rendering is not enough: `useStore` on the server
 * returns its initial snapshot, so a static render reports no edges and would pass a broken build.
 */

const PASTE = "A [a fox in snow]\nB [a whale over a city]\nC [a lantern in fog]";

async function mount(collapsed: boolean, edges: any[] = [], text = PASTE, parse: Record<string, unknown> = {}) {
  const { useStore } = await import("../src/lib/store");
  const { ParserNode } = await import("../src/components/ParserNode");

  useStore.getState().load({
    name: "t",
    nodes: [
      { id: "p", type: "parser", position: { x: 0, y: 0 }, data: { text, parse, ...(collapsed ? { collapsed: true } : {}) } },
      { id: "m", type: "model", position: { x: 500, y: 0 }, data: { modelId: "a2e-image", params: {}, manual: {} } },
    ],
    edges,
  } as any, { force: true });

  const dom = new JSDOM("<div id='root'></div>", { pretendToBeVisual: true });
  const g = globalThis as any;
  g.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
  g.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
  g.ResizeObserver = (dom.window as any).ResizeObserver ?? class { observe() {} unobserve() {} disconnect() {} };
  g.IS_REACT_ACT_ENVIRONMENT = true;

  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  const data = useStore.getState().nodes.find((n) => n.id === "p")!.data;
  await act(async () => {
    root.render(createElement(ReactFlowProvider, null, createElement(ParserNode as any, { id: "p", data, selected: false } as any)));
  });

  const ids = [...container.querySelectorAll("[data-handleid]")].map((el) => el.getAttribute("data-handleid")!);
  return { handles: ids.filter((i) => /^out-\d+$/.test(i)), all: ids, html: container.innerHTML, root };
}

describe("prompt parser handles", () => {
  beforeEach(async () => {
    const { useStore } = await import("../src/lib/store");
    useStore.getState().set({ runtime: {} });
  });

  it("renders one source handle per prompt when collapsed", async () => {
    const { handles } = await mount(true);
    expect(handles).toEqual(["out-0", "out-1", "out-2"]);
  });

  it("renders the same handles expanded, so collapsing changes nothing about the wiring", async () => {
    const collapsed = await mount(true);
    const expanded = await mount(false);
    expect(expanded.handles).toEqual(collapsed.handles);
  });

  it("keeps an address that is wired but has no prompt yet", async () => {
    // Two prompts, an address already wired at index 2: without that handle its connection dangles.
    const { handles } = await mount(true, [
      { id: "e3", source: "p", sourceHandle: "out-2", target: "m", targetHandle: "prompt" },
    ], "A [one]\nB [two]");
    expect(handles).toEqual(["out-0", "out-1", "out-2"]);
  });

  it("labels each row with its prompt while collapsed, so the wiring reads at a glance", async () => {
    const { html } = await mount(true);
    expect(html).toContain("a fox in snow");
    expect(html).toContain("a lantern in fog");
  });

  it("numbers the rows so a handle can be matched to a prompt", async () => {
    const { html } = await mount(true);
    expect(html).toContain(">01<");
    expect(html).toContain(">03<");
  });

  it("draws no numbered handles when nothing is parsed and nothing is wired", async () => {
    const { handles } = await mount(true, [], "");
    expect(handles).toEqual([]);
  });

  it("keeps the header handle either way, since it carries every prompt at once", async () => {
    const collapsed = await mount(true);
    const expanded = await mount(false);
    expect(collapsed.all).toContain("out");
    expect(expanded.all).toContain("out");
  });

  it("marks an address past the last prompt as skipped, not as a repeat", async () => {
    // Three prompts, an address wired at index 3: it must read as empty, because nothing will run
    // there — the label is the only place the user learns that before running the request.
    const { handles, html } = await mount(true, [
      { id: "e4", source: "p", sourceHandle: "out-3", target: "m", targetHandle: "prompt" },
    ]);
    expect(handles).toEqual(["out-0", "out-1", "out-2", "out-3"]);
    expect(html).toContain('data-empty="1"');
  });

  it("shows no skipped marker when the list is set to repeat", async () => {
    const { html } = await mount(true, [], PASTE, { overflow: "cycle" });
    expect(html).not.toContain('data-empty="1"');
  });
});
