import { describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";

/**
 * The guided first-visit tour: six cards (Welcome → Prompt → Node → Wire → Run → Price),
 * then the browser is marked established — and a
 * first-timer without an API key is handed to the key prompt once the overlay is down.
 *
 * Globals (window / document / localStorage) are installed before the modules load because
 * the modal attaches a keydown listener and the store reads browser storage at import time.
 */

function makeDom() {
  const dom = new JSDOM("<div id='root'></div>", { url: "http://localhost/", pretendToBeVisual: true });
  const g = globalThis as any;
  g.IS_REACT_ACT_ENVIRONMENT = true;
  g.window = dom.window;
  g.document = dom.window.document;
  g.localStorage = dom.window.localStorage;
  g.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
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

const buttonWith = (container: Element, text: string) =>
  [...container.querySelectorAll("button")].find((b) => (b.textContent ?? "").includes(text));

describe("guided welcome tour", () => {
  it("walks every step, then establishes the browser and hands off to the API-key prompt", async () => {
    const dom = makeDom();
    const { TutorialModal } = await import("../src/components/TutorialModal");
    const { useStore } = await import("../src/lib/store");

    // Simulate the App's first-visit effect: a brand-new browser with the tour open.
    useStore.setState({ newAccount: true, modal: "tutorial" });
    expect(useStore.getState().apiKeySet).toBe(false);

    const r = render(createElement(TutorialModal));
    await r.mount();

    // Step 1 — welcome.
    expect(r.container.textContent).toContain("Your ideas, wired together.");
    expect(r.container.textContent).toContain("1 / 6");

    // Walk forward through Prompt → Node → Wire → Run → Price.
    const seen = ["Start with words.", "Each block is an AI model.", "Connect the dots.", "Press Run and watch it flow."];
    for (const title of seen) {
      const next = buttonWith(r.container, "Next");
      expect(next, `Next button before "${title}"`).toBeTruthy();
      await click(next!);
      expect(r.container.textContent).toContain(title);
    }
    await click(buttonWith(r.container, "Next")!);
    expect(r.container.textContent).toContain("Dollars, before you commit.");
    expect(r.container.textContent).toContain("6 / 6");
    expect(buttonWith(r.container, "Start creating")).toBeTruthy();

    // Back returns to the previous card without losing the tour, and Next returns to the finale.
    await click(buttonWith(r.container, "Back")!);
    expect(r.container.textContent).toContain("Press Run and watch it flow.");
    await click(buttonWith(r.container, "Next")!);
    expect(r.container.textContent).toContain("Dollars, before you commit.");

    // Finish: browser established, overlay down, localStorage flag written.
    await click(buttonWith(r.container, "Start creating")!);
    expect(localStorage.getItem("a2e-flow:tutorial")).toBe("done");
    expect(useStore.getState().newAccount).toBe(false);
    expect(useStore.getState().modal).toBeNull();

    // A first-timer with no key gets the key prompt once the tour is fully down.
    await act(async () => { await new Promise((r) => setTimeout(r, 550)); });
    expect(useStore.getState().modal).toBe("key");

    await r.unmount();
    dom.window.close();
  });

  it("is a labelled, focus-trapped dialog and announces each changed tour step", async () => {
    const dom = makeDom();
    const { TutorialModal } = await import("../src/components/TutorialModal");
    const { useStore } = await import("../src/lib/store");
    useStore.setState({ newAccount: false, modal: "tutorial" });

    const r = render(createElement(TutorialModal));
    await r.mount();
    const dialog = r.container.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog.getAttribute("aria-labelledby")).toBeTruthy();
    expect(r.container.querySelector('[aria-live="polite"]')?.textContent).toContain("Your ideas, wired together.");

    const next = buttonWith(r.container, "Next")!;
    next.focus();
    await act(async () => {
      next.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    });
    expect(dom.window.document.activeElement).toBe(r.container.querySelector('[aria-label="Close dialog"]'));

    await click(buttonWith(r.container, "Next")!);
    expect(r.container.querySelector('[aria-live="polite"]')?.textContent).toContain("Start with words.");
    await act(async () => {
      dom.window.document.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(useStore.getState().modal).toBeNull();
    await r.unmount();
    dom.window.close();
  });

  it("closes from Skip without opening anything else when the browser already has a key", async () => {
    const dom = makeDom();
    const { TutorialModal } = await import("../src/components/TutorialModal");
    const { useStore } = await import("../src/lib/store");

    useStore.setState({ newAccount: true, modal: "tutorial" });
    // Returning visitor replaying the tour from the shortcuts modal: established, keyed.
    useStore.setState({ newAccount: false });

    const r = render(createElement(TutorialModal));
    await r.mount();
    await click(buttonWith(r.container, "Skip tour")!);

    expect(localStorage.getItem("a2e-flow:tutorial")).toBe("done");
    expect(useStore.getState().modal).toBeNull();

    await act(async () => { await new Promise((r) => setTimeout(r, 550)); });
    expect(useStore.getState().modal).toBeNull(); // no key prompt for established browsers

    await r.unmount();
    dom.window.close();
  });
});
