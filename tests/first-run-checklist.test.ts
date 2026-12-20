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
    useStore.setState({ apiKeySet: false, runSnapshots: [], modal: null, nodes: [] });

    const r = render(createElement(FirstRunChecklist));
    await r.mount();

    const text = card(r.container)?.textContent ?? "";
    expect(text).toContain("Finish setting up");
    expect(card(r.container)?.className).toContain("bottom-16");
    expect(text).toContain("Add an API token or key profile");
    expect(text).toContain("Check your prepaid balance");
    expect(text).toContain("Choose a starter workflow");
    // Both the token and starter-workflow steps are actionable from the card.
    const buttons = [...r.container.querySelectorAll("button")];
    expect(buttons.some((b) => b.textContent === "Add token")).toBe(true);
    expect(buttons.some((b) => b.textContent === "Choose template")).toBe(true);
    await click(buttons.find((b) => b.textContent === "Choose template")!);
    expect(useStore.getState().modal).toBe("templates");

    await r.unmount();
  });

  it("recognizes per-node profiles without pretending a default-token balance was checked", async () => {
    makeDom();
    const { FirstRunChecklist } = await import("../src/components/FirstRunChecklist");
    const { useStore } = await import("../src/lib/store");
    const { clearKeyProfiles, saveKeyProfile } = await import("../src/lib/keyProfiles");
    const { DEFAULT_BASE } = await import("../src/lib/api");
    clearKeyProfiles();
    useStore.setState({ apiKeySet: false, baseUrl: DEFAULT_BASE, runSnapshots: [], modal: null, nodes: [] });
    saveKeyProfile({ id: "profile-only", name: "A2E video", baseUrl: "https://api.a2e.ai", apiKey: "sk_profile" });

    const r = render(createElement(FirstRunChecklist));
    await r.mount();
    const steps = [...r.container.querySelectorAll("li")];
    expect(steps[0].textContent).toContain("Add an API token or key profile");
    expect(steps[0].querySelector("p")?.className).toContain("line-through");
    expect(steps[1].textContent).toContain("balance checks use the default API token");
    const setDefault = [...r.container.querySelectorAll("button")].find((button) => button.textContent === "Set default token")!;
    await click(setDefault);
    expect(useStore.getState().modal).toBe("key");

    await r.unmount();
    clearKeyProfiles();
  });

  it("offers a guarded workflow run once a model exists", async () => {
    makeDom();
    const { FirstRunChecklist } = await import("../src/components/FirstRunChecklist");
    const { useStore } = await import("../src/lib/store");
    useStore.setState({
      apiKeySet: true,
      runSnapshots: [],
      modal: null,
      nodes: [{ id: "model-1", type: "model", position: { x: 0, y: 0 }, data: {} }] as any,
    });
    const r = render(createElement(FirstRunChecklist));
    await r.mount();

    let runRequested = 0;
    const onRunRequest = () => { runRequested++; };
    window.addEventListener("workflow-run-request", onRunRequest);
    await click([...r.container.querySelectorAll("button")].find((b) => b.textContent === "Run workflow")!);
    expect(runRequested).toBe(1);
    expect(card(r.container)?.textContent).toContain("review the scope and estimate");
    window.removeEventListener("workflow-run-request", onRunRequest);
    await r.unmount();
  });

  it("completes itself as the token, balance, and first run land — then hides", async () => {
    makeDom();
    const { FirstRunChecklist } = await import("../src/components/FirstRunChecklist");
    const { useStore } = await import("../src/lib/store");
    useStore.setState({ apiKeySet: false, runSnapshots: [], modal: null, nodes: [] });

    const r = render(createElement(FirstRunChecklist));
    await r.mount();
    expect(card(r.container)).toBeTruthy();

    // 1. Token added.
    await act(async () => { useStore.setState({ apiKeySet: true }); });
    expect(card(r.container)?.textContent).toContain("Add an API token or key profile");
    let refreshRequested = 0;
    const onRefreshRequest = () => { refreshRequested++; };
    window.addEventListener("api-account-balance-refresh-request", onRefreshRequest);
    await click([...r.container.querySelectorAll("button")].find((b) => b.textContent === "Check balance")!);
    expect(refreshRequested).toBe(1);
    window.removeEventListener("api-account-balance-refresh-request", onRefreshRequest);

    // 2. A different provider's cached balance must not complete this step.
    const activeBaseUrl = useStore.getState().baseUrl;
    await act(async () => {
      window.dispatchEvent(new window.CustomEvent("api-account-balance-updated", {
        detail: { baseUrl: "https://other-provider.example", balanceUsd: 5 },
      }));
    });
    expect(card(r.container)?.textContent).toContain("Check your prepaid balance");

    // 3. First run lands in the store's run history, but the other provider's
    // wallet still cannot complete this provider-specific balance check.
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
    expect(card(r.container)).toBeTruthy();
    await act(async () => {
      window.dispatchEvent(new window.CustomEvent("api-account-balance-updated", {
        detail: { baseUrl: activeBaseUrl, balanceUsd: 0 },
      }));
    });
    // All three done: the card is gone for good (zero is still a checked balance).
    expect(card(r.container)).toBeNull();

    await r.unmount();
  });

  it("reopens the balance step when the active token changes on the same gateway", async () => {
    makeDom();
    const { FirstRunChecklist } = await import("../src/components/FirstRunChecklist");
    const { useStore } = await import("../src/lib/store");
    const { DEFAULT_BASE } = await import("../src/lib/api");
    useStore.setState({ runtime: {}, apiKeySet: false, baseUrl: DEFAULT_BASE, runSnapshots: [], modal: null, nodes: [] });
    expect(useStore.getState().setApi("first-profile-key", DEFAULT_BASE)).toBe(true);

    const r = render(createElement(FirstRunChecklist));
    await r.mount();
    const balanceStep = () => [...r.container.querySelectorAll("p")].find((p) => p.textContent === "Check your prepaid balance")!;
    await act(async () => {
      window.dispatchEvent(new window.CustomEvent("api-account-balance-updated", {
        detail: { baseUrl: DEFAULT_BASE, balanceUsd: 4.25 },
      }));
    });
    expect(balanceStep().className).toContain("line-through");

    // setApi clears the old snapshot and broadcasts a credential change. The
    // checklist must not claim the new token's balance has already been checked.
    await act(async () => {
      expect(useStore.getState().setApi("second-profile-key", DEFAULT_BASE)).toBe(true);
    });
    expect(balanceStep().className).not.toContain("line-through");
    await r.unmount();
  });

  it("stays dismissed once the visitor closes it", async () => {
    makeDom();
    const { FirstRunChecklist } = await import("../src/components/FirstRunChecklist");
    const { useStore } = await import("../src/lib/store");
    useStore.setState({ apiKeySet: false, runSnapshots: [], modal: null, nodes: [] });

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
