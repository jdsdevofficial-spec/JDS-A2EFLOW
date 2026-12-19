import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";

/**
 * Editorial review #3 + #8 — the gates and labels that decide a press.
 *
 * - Unknown rates require confirmation: nothing is sent until the panel naming
 *   each unpriced node is acknowledged.
 * - The spend ceiling holds when the priced part of a run is enforceable.
 * - The Run button states node count and estimated total.
 * - The dry-run plan distinguishes new / retry / cached / kept-stale steps.
 * - The cost badge pairs the catalog estimate with what was actually charged.
 */

const engine = vi.hoisted(() => ({
  runNodes: vi.fn(async (..._args: any[]) => {}),
  stopAll: vi.fn(),
  quoteNode: vi.fn(async () => {}),
}));
vi.mock("../src/lib/engine", () => ({
  runNodes: engine.runNodes,
  stopAll: engine.stopAll,
  quoteNode: engine.quoteNode,
}));

const frame = (id: string, x: number, y: number, title: string) => ({ id, type: "frame", position: { x, y }, width: 600, height: 400, data: { title } }) as any;
const model = (id: string, x: number, y: number) => ({ id, type: "model", position: { x, y }, width: 300, height: 300, data: { modelId: "a2e-image", params: {}, manual: {} } }) as any;

async function menu(opts: { quotes: Record<string, number>; ceiling?: number }) {
  const { useStore } = await import("../src/lib/store");
  const { RunScope } = await import("../src/components/RunScope");
  useStore.getState().set({ runtime: {}, apiKeySet: true, toasts: [] } as any);
  if (opts.ceiling != null) useStore.getState().setSettings({ maxRunBudgetUsd: opts.ceiling });
  else useStore.getState().setSettings({ maxRunBudgetUsd: 0 });
  useStore.getState().load({
    name: "t",
    nodes: [
      { id: "p", type: "parser", position: { x: -500, y: 0 }, data: { text: "[a fox]|[a wolf]", parse: { mode: "separator", separator: "[", bracketBlocks: true } } } as any,
      frame("g1", 0, 0, "SHOT"),
      model("a", 30, 40),
      model("z", 730, 40),
    ],
    edges: [
      { id: "e0", source: "p", sourceHandle: "out-0", target: "a", targetHandle: "prompt" } as any,
      { id: "e1", source: "p", sourceHandle: "out-1", target: "z", targetHandle: "prompt" } as any,
    ],
  } as any, { force: true });
  for (const [id, quote] of Object.entries(opts.quotes)) {
    useStore.getState().setRuntime(id, { quote });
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
  await act(async () => {
    (container.querySelector("[aria-expanded]") as HTMLElement).dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });

  const press = async (match: RegExp) => {
    const btn = [...container.querySelectorAll("button")].find((b) => match.test(b.textContent ?? ""))!;
    expect(btn, `no button matching ${match}`).toBeTruthy();
    await act(async () => { btn.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  };
  return { container, press, root, win: dom.window };
}

beforeEach(() => {
  localStorage.clear();
  engine.runNodes.mockClear();
});

describe("unknown rates require confirmation before anything is sent", () => {
  it("holds the press at a panel naming the unpriced nodes, then runs on Run anyway", async () => {
    // `a` is priced, `z` has no live rate — the mixed case the review describes.
    const m = await menu({ quotes: { a: 40 } });

    await m.press(/Run workflow/);
    // The press did NOT go through…
    expect(engine.runNodes).not.toHaveBeenCalled();
    const panel = m.container.querySelector('[aria-label="Confirm run with unknown rates"]');
    expect(panel, "confirm panel should be open").toBeTruthy();
    const text = panel!.textContent ?? "";
    expect(text).toContain("with no live rate");
    expect(text).toContain("Rate unknown");
    // The node without a price is named (its canvas label), not just counted.
    expect(text).toMatch(/A2E Image|z/);
    expect(text).toContain("Run anyway");

    // Acknowledging sends exactly the gated run.
    await m.press(/Run anyway/);
    expect(engine.runNodes).toHaveBeenCalledTimes(1);
    const [ids, , real] = engine.runNodes.mock.calls[0];
    expect([...ids].sort()).toEqual(["a", "z"]);
    expect([...real].sort()).toEqual(["a", "z"]);
    // Panel is gone after the press.
    expect(m.container.querySelector('[aria-label="Confirm run with unknown rates"]')).toBeNull();

    await act(async () => { m.root.unmount(); });
  });

  it("sends a fully-priced scope directly, with no confirmation in the way", async () => {
    const m = await menu({ quotes: { a: 40, z: 35 } });
    await m.press(/Run workflow/);
    expect(engine.runNodes).toHaveBeenCalledTimes(1);
    expect(m.container.querySelector('[aria-label="Confirm run with unknown rates"]')).toBeNull();
    await act(async () => { m.root.unmount(); });
  });
});

describe("the spend ceiling", () => {
  it("blocks a run whose known estimate is above the budget, before anything is sent", async () => {
    const m = await menu({ quotes: { a: 40, z: 35 }, ceiling: 50 });
    await m.press(/Run workflow/);
    expect(engine.runNodes).not.toHaveBeenCalled();
    const toasts = (await import("../src/lib/store")).useStore.getState().toasts;
    expect(toasts.some((t) => t.msg.includes("per-run budget"))).toBe(true);
    // No confirmation panel either — a ceiling breach is a refusal, not a question.
    expect(m.container.querySelector('[aria-label="Confirm run with unknown rates"]')).toBeNull();
    await act(async () => { m.root.unmount(); });
  });

  it("lets a run inside the budget through untouched", async () => {
    const m = await menu({ quotes: { a: 40, z: 35 }, ceiling: 100 });
    await m.press(/Run workflow/);
    expect(engine.runNodes).toHaveBeenCalledTimes(1);
    await act(async () => { m.root.unmount(); });
  });
});

describe("the run button label", () => {
  it("states node count and estimated total — not a bare rounded number", async () => {
    const m = await menu({ quotes: { a: 40, z: 35 } });
    const btn = [...m.container.querySelectorAll("button")].find((b) => /Run workflow/.test(b.textContent ?? ""))!;
    const text = btn.textContent ?? "";
    expect(text).toContain("2 nodes");
    expect(text).toContain("≈ $75.00");
    await act(async () => { m.root.unmount(); });
  });
});

describe("the dry-run plan distinguishes the step states", () => {
  it("labels new vs retry work, and marks a kept result whose upstream re-runs", async () => {
    const { createDryRunPlan } = await import("../src/lib/dryRun");
    const modelNode = (id: string) => ({ id, type: "model", position: { x: 0, y: 0 }, data: { modelId: "a2e-image", params: {} } }) as any;
    const done = { status: "done", results: [{ type: "image", url: "https://cdn.test/x.png" }] } as any;
    const nodes = [modelNode("fresh"), modelNode("errored"), modelNode("kept"), modelNode("keptStale")];
    const edges = [{ source: "fresh", target: "keptStale" }];
    const runtime: Record<string, any> = {
      fresh: { status: "idle" },
      errored: { status: "error", error: "boom" },
      kept: { ...done },
      keptStale: { ...done },
    };
    const plan = createDryRunPlan(nodes, edges, runtime);
    const byId = Object.fromEntries(plan.steps.map((s) => [s.id, s]));
    expect(byId.fresh.state).toBe("ready");
    expect(byId.fresh.prior).toBe("new");
    expect(byId.errored.state).toBe("ready");
    expect(byId.errored.prior).toBe("retry");
    // Cached, untouched by this run…
    expect(byId.kept.state).toBe("reuse");
    expect(byId.kept.staleUpstream).toBeFalsy();
    // …and cached but about to be out of date, because `fresh` re-runs above it.
    expect(byId.keptStale.state).toBe("reuse");
    expect(byId.keptStale.staleUpstream).toBe(true);
  });
});

describe("the cost badge pairs estimate with charge", () => {
  it("shows catalog estimate → actual charge once a run completes", async () => {
    const { CostBadge } = await import("../src/components/CostBadge");
    const { useStore } = await import("../src/lib/store");
    useStore.setState({
      runtime: {
        n1: { status: "done", quote: 0.5, coins: 42, results: [{ type: "image", url: "https://cdn.test/i.png" }] },
        n2: { status: "done", quote: null, coins: 17, results: [{ type: "image", url: "https://cdn.test/j.png" }] },
        n3: { status: "idle", quote: 1.25 },
      },
    } as any);

    const dom = new JSDOM("<div id='root'></div>", { pretendToBeVisual: true });
    const g = globalThis as any;
    g.window = dom.window;
    g.document = dom.window.document;
    g.IS_REACT_ACT_ENVIRONMENT = true;
    const container = dom.window.document.getElementById("root")!;
    const root = createRoot(container);

    await act(async () => { root.render(createElement(CostBadge, { id: "n1" })); });
    expect(container.textContent).toContain("≈ $0.50 → $0.42");

    // No pre-run rate, but a real charge: the actual number still lands.
    await act(async () => { root.render(createElement(CostBadge, { id: "n2" })); });
    expect(container.textContent).toContain("$0.17 charged");

    // Not yet run: the plain estimate is untouched by the pairing.
    await act(async () => { root.render(createElement(CostBadge, { id: "n3" })); });
    expect(container.textContent).toContain("≈ $1.25");
    expect(container.textContent).not.toContain("→");

    await act(async () => { root.unmount(); });
  });
});
