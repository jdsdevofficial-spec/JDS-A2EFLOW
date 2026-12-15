import { describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";

/**
 * A modal nobody can operate is a modal half the users can't use.
 *
 * These mount the real shared Modal and check the three things a keyboard or
 * screen-reader user needs: it announces itself as a dialog with its title,
 * Escape closes it, and focus is trapped inside (then handed back on close).
 * The backdrop-click path was never the problem — the keyboard had no path
 * at all before this.
 */

function withDom(): JSDOM {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { pretendToBeVisual: true });
  const g = globalThis as any;
  g.window = dom.window;
  g.document = dom.window.document;
  g.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
  g.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
  g.IS_REACT_ACT_ENVIRONMENT = true;
  // navigator is deliberately not assigned — node's own global is getter-only.
  return dom;
}

async function mountModal() {
  const { Modal } = await import("../src/components/ui");
  const dom = withDom();
  const container = dom.window.document.createElement("div");
  dom.window.document.body.appendChild(container);
  const root = createRoot(container);
  let closed = 0;
  const el = createElement(
    Modal as any,
    { title: "Test dialog", onClose: () => (closed += 1) },
    createElement("button", { "aria-label": "inner" }, "inner"),
    createElement("button", { "aria-label": "last" }, "last"),
  );
  await act(async () => root.render(el));
  return { dom, container, root, closed: () => closed };
}

describe("Modal accessibility", () => {
  it("announces itself as a modal dialog with its title", async () => {
    const { dom, root } = await mountModal();
    const dialog = dom.window.document.querySelector("[role=dialog]") as HTMLElement | null;
    expect(dialog).not.toBeNull();
    expect(dialog!.getAttribute("aria-modal")).toBe("true");
    const labelId = dialog!.getAttribute("aria-labelledby");
    expect(labelId).toBeTruthy();
    expect(dom.window.document.getElementById(labelId!)?.textContent).toBe("Test dialog");
    await act(async () => root.unmount());
  });

  it("Escape closes the dialog", async () => {
    const { dom, root, closed } = await mountModal();
    expect(closed()).toBe(0);
    await act(async () => {
      dom.window.document.dispatchEvent(
        new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    expect(closed()).toBe(1);
    await act(async () => root.unmount());
  });

  it("Tab wraps focus inside the dialog", async () => {
    const { dom, root } = await mountModal();
    const dialog = dom.window.document.querySelector("[role=dialog]") as HTMLElement;
    const last = dom.window.document.querySelector("[aria-label=last]") as HTMLElement;
    last.focus();
    expect(dom.window.document.activeElement).toBe(last);
    // Tab from the last focusable must wrap to the first — focus cannot
    // escape behind the modal. The first focusable in the dialog chrome is
    // the close button.
    await act(async () => {
      dialog.dispatchEvent(
        new dom.window.KeyboardEvent("keydown", { key: "Tab", bubbles: true }),
      );
    });
    expect(dom.window.document.activeElement).toBe(
      dom.window.document.querySelector("[aria-label='Close dialog']"),
    );
    await act(async () => root.unmount());
  });
});
