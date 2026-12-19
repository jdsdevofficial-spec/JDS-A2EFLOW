import { beforeEach, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";

/**
 * Editorial review #1 — the post-sign-in checklist (token, balance, first run).
 *
 * It appears on the signed-in canvas for a fresh account, completes itself as
 * each condition lands (store flag, balance snapshot event, run history),
 * hides when all three are done, and stays dismissed once closed.
 */

function makeDom() {
  const dom = new JSDOM("<div id='root'></div>", { url: "http://localhost/dashboard", pretendToBeVisual: true });
  const g = globalThis as any;
  g.IS_REACT_ACT_ENVIRONMENT = true;
  g.window = dom.window;
  g.document = dom.window.document;
  g.localStorage = dom.window.localStorage;
  return dom;
}

function render(el: React.ReactElement) {
  const container = (globalThis as any).document.getElementById("root")!;
  const root = createRoot(container);
  return {
    container,
    async mount() {
      await act(async () => { root.render(el); });
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    },
    async unmount() { await act(async () => { root.unmount(); }); },
  };
}

const click = async (el: Element) => {
  await act(async () => { (el as HTMLElement).click(); });
};

const card = (container: Element) => container.querySelector('[aria-label="Setup checklist"]');

beforeEach(() => {
  localStorage.clear();
});

describe("the post-sign-in setup checklist", () => {
  it("shows the three steps for a fresh account", async () => {
    makeDom();
    const { FirstRunChecklist } = await import("../src/components/FirstRunChecklist");
    const { useStore } = await import("../src/lib/store");
    useStore.setState({ apiKeySet: false, runSnapshots: [], modal: null });

    const r = render(createElement(FirstRunChecklist));
    await r.mount();

    const text = card(r.container)?.textContent ?? "";
    expect(text).toContain("Finish setting up");
    expect(text).toContain("Add your Cheap.dev API token");
    expect(text).toContain("Check your prepaid balance");
    expect(text).toContain("Run your first workflow");
    // The token step is actionable from the card itself.
    expect([...r.container.querySelectorAll("button")].some((b) => b.textContent === "Add token")).toBe(true);

    await r.unmount();
  });

  it("completes itself as the token, balance, and first run land — then hides", async () => {
    makeDom();
    const { FirstRunChecklist } = await import("../src/components/FirstRunChecklist");
    const { useStore } = await import("../src/lib/store");
    useStore.setState({ apiKeySet: false, runSnapshots: [], modal: null });

    const r = render(createElement(FirstRunChecklist));
    await r.mount();
    expect(card(r.container)).toBeTruthy();

    // 1. Token added.
    await act(async () => { useStore.setState({ apiKeySet: true }); });
    expect(card(r.container)?.textContent).toContain("Add your Cheap.dev API token");

    // 2. Balance probe announces its snapshot.
    await act(async () => {
      window.dispatchEvent(new window.Event("cheapdev-account-balance-updated"));
    });
    expect(card(r.container)?.textContent).toContain("Check your prepaid balance");

    // 3. First run lands in the store's run history.
    await act(async () => {
      useStore.setState({
        runSnapshots: [
          {
            id: "run-1",
            startedAt: Date.now(),
            finishedAt: Date.now(),
            status: "done",
            scope: "node",
            nodeIds: ["node-1"],
            graph: { nodes: [], edges: [] },
          },
        ],
      });
    });
    // All three done: the card is gone for good (no nagging after success).
    expect(card(r.container)).toBeNull();

    await r.unmount();
  });

  it("stays dismissed once the visitor closes it", async () => {
    makeDom();
    const { FirstRunChecklist } = await import("../src/components/FirstRunChecklist");
    const { useStore } = await import("../src/lib/store");
    useStore.setState({ apiKeySet: false, runSnapshots: [], modal: null });

    const r = render(createElement(FirstRunChecklist));
    await r.mount();
    expect(card(r.container)).toBeTruthy();

    const dismiss = r.container.querySelector('[aria-label="Dismiss setup checklist"]');
    expect(dismiss).toBeTruthy();
    await click(dismiss!);
    expect(card(r.container)).toBeNull();
    expect(localStorage.getItem("a2e-flow:first-run-checklist")).toBe("1");

    // A fresh mount (page reload) reads the flag and never flashes the card.
    await r.unmount();
    const r2 = render(createElement(FirstRunChecklist));
    await r2.mount();
    expect(card(r2.container)).toBeNull();
    await r2.unmount();
  });
});
