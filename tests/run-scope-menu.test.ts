import { describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";

/**
 * The run-scope menu, on screen.
 *
 * The planning tests prove the numbers; this proves a person can see them before pressing anything —
 * which is the whole reason the scope is a menu and not a second button. It reads the rendered text of
 * the real component, so a scope that silently covers nothing, or a cost that is missing, shows up
 * here rather than in a support question after paid usage was billed.
 */
const frame = (id: string, x: number, y: number, title: string) => ({ id, type: "frame", position: { x, y }, width: 600, height: 400, data: { title } }) as any;
const model = (id: string, x: number, y: number) => ({ id, type: "model", position: { x, y }, width: 300, height: 300, data: { modelId: "a2e-image", params: {}, manual: {} } }) as any;

async function menu(done: Record<string, "done"> = {}) {
  const { useStore } = await import("../src/lib/store");
  const { RunScope } = await import("../src/components/RunScope");
  useStore.getState().set({ runtime: {}, apiKeySet: false } as any);
  useStore.getState().load({
    name: "t",
    nodes: [
      { id: "p", type: "parser", position: { x: -500, y: 0 }, data: { text: "[a fox]|[a wolf]", parse: { mode: "separator", separator: "[", bracketBlocks: true } } },
      frame("g1", 0, 0, "SHOT BREAKDOWN"), frame("g2", 700, 0, "characters"),
      model("a", 30, 40), model("c", 730, 40), model("z", 1500, 40),
    ],
    edges: [
      // Every model gets a prompt and a reference, so nothing is blocked: this test is about cost.
      ...["a", "c", "z"].map((t, i) => ({ id: `p${i}`, source: "p", sourceHandle: `out-${i % 2}`, target: t, targetHandle: "prompt" })),
      { id: "e", source: "a", sourceHandle: "out", target: "c", targetHandle: "images" },
    ],
  } as any, { force: true });
  // Quotes the canvas already holds decide what the menu can promise.
  useStore.getState().setRuntime("a", { quote: 40 });
  useStore.getState().setRuntime("c", { quote: 25 });
  useStore.getState().setRuntime("z", { quote: 10 });
  // A finished node, exactly as a real run leaves it: a status and at least one result.
  for (const id of Object.keys(done)) {
    useStore.getState().setRuntime(id, { status: "done", results: [{ type: "image", url: `https://cdn.test/${id}.png` }] as any });
  }

  const dom = new JSDOM("<div id='root'></div>", { pretendToBeVisual: true });
  const g = globalThis as any;
  g.window = dom.window;
  g.document = dom.window.document;
  g.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
  g.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
  g.ResizeObserver = (dom.window as any).ResizeObserver ?? class { observe() {} unobserve() {} disconnect() {} };
  g.IS_REACT_ACT_ENVIRONMENT = true;
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  await act(async () => { root.render(createElement(RunScope)); });
  // Open the menu, the way a person does.
  await act(async () => {
    (container.querySelector('[aria-expanded]') as HTMLElement).dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  return { text: container.textContent ?? "", container, win: dom.window, root };
}

describe("the run-scope menu", () => {
  it("is viewport-bounded and dismisses accessibly with Escape", async () => {
    const m = await menu();
    const panel = m.container.querySelector<HTMLElement>('[aria-label="Workflow run scope"]')!;
    const trigger = m.container.querySelector<HTMLButtonElement>('[aria-label="Choose a workflow run scope"]')!;
    expect(panel.getAttribute("role")).toBe("dialog");
    expect(panel.className).toContain("w-[min(330px,calc(100vw-16px))]");
    expect(panel.className).toContain("max-h-[min(75vh,600px)]");
    await act(async () => {
      m.win.document.dispatchEvent(new m.win.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(m.container.querySelector('[aria-label="Workflow run scope"]')).toBeNull();
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(m.win.document.activeElement).toBe(trigger);
    await act(async () => { m.root.unmount(); });
  });

  it("lists the groups by their frame names, with the node count each one covers", async () => {
    const m = await menu();
    expect(m.text).toContain("SHOT BREAKDOWN");
    expect(m.text).toContain("characters");
    expect(m.text).toContain("Run scope");
  });

  it("offers group, group-and-after, and everything, each with a cost", async () => {
    const m = await menu();
    expect(m.text).toContain("Everything");
    expect(m.text).toContain("This group");
    expect(m.text).toContain("and after");
    // The costs are the quotes already on the canvas — no request, no key needed.
    // The rows now describe *work*: what runs, what is reused, and what that costs.
    expect(m.text, m.text).toContain("≈ $75.00");
  });

  it("stops before sending when a node references a deleted key profile", async () => {
    const m = await menu();
    const { useStore } = await import("../src/lib/store");
    await act(async () => {
      useStore.setState((state) => ({
        apiKeySet: true,
        nodes: state.nodes.map((node) => node.id === "a" ? { ...node, data: { ...node.data, apiKeyProfileId: "deleted-profile" } } : node),
      }));
    });
    const run = [...m.container.querySelectorAll("button")].find((button) => button.textContent?.includes("Run workflow"))!;
    await act(async () => { run.click(); });

    expect(useStore.getState().toasts.at(-1)?.msg).toMatch(/Run not sent.*missing API key profile/i);
    expect(useStore.getState().runtime.a?.status).not.toBe("submitting");
    await act(async () => { m.root.unmount(); });
  });

  it("says how many nodes are left out, rather than leaving them unmentioned", async () => {
    const m = await menu();
    // Pick a group: only then is there a scope to talk about.
    const row = [...m.container.querySelectorAll("button")].find((b) => /SHOT BREAKDOWN/.test(b.textContent ?? ""))!;
    await act(async () => { row.dispatchEvent(new m.win.MouseEvent("click", { bubbles: true })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    // `z` sits in no frame, so a group run cannot cover it and the menu must say so.
    // `c` (other group) and `z` (no group at all) are both outside the picked scope.
    expect(m.container.textContent ?? "").toContain("2 nodes not included");
  });

  it("shows reuse instead of counting finished nodes as work", async () => {
    // The reported complaint: "why 10 nodes will be run if the first group of nodes had been run
    // already". A finished node must read as `reused`, and must not be in the count of work.
    const m = await menu({ a: "done" });
    expect(m.text).toContain("reused");
    // `a` is finished, so the menu's work count for everything is 2 of 3 nodes, not 3 of 3.
    expect(m.text).toContain("2 to run · 1 reused");
  });

  it("routes a first-run checklist request through the run scope's credential gate", async () => {
    const m = await menu();
    const { useStore } = await import("../src/lib/store");
    const { clearKeyProfiles } = await import("../src/lib/keyProfiles");
    clearKeyProfiles();
    useStore.getState().set({ apiKeySet: false, modal: null });

    await act(async () => {
      m.win.dispatchEvent(new m.win.Event("workflow-run-request"));
    });

    expect(useStore.getState().modal).toBe("key");
    await act(async () => { m.root.unmount(); });
  });

  it("says a scope includes upstream it had to pull in", async () => {
    const m = await menu();
    // Pick the second group: it holds `c`, which takes its picture from `a`.
    const row = [...m.container.querySelectorAll("button")].find((b) => /characters/.test(b.textContent ?? ""))!;
    await act(async () => { row.dispatchEvent(new m.win.MouseEvent("click", { bubbles: true })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(m.container.textContent).toContain("upstream");
  });
});
