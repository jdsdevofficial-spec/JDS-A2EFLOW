import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";

vi.mock("../src/components/AccountMenu", () => ({ AccountMenu: () => null }));

let cleanup: (() => Promise<void>) | null = null;

afterEach(async () => {
  await cleanup?.();
  cleanup = null;
});

async function mountTopBar() {
  const dom = new JSDOM("<div id='root'></div>", { pretendToBeVisual: true });
  const g = globalThis as any;
  g.window = dom.window;
  g.document = dom.window.document;
  g.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
  g.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
  g.IS_REACT_ACT_ENVIRONMENT = true;
  const { TopBar } = await import("../src/components/TopBar");
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  await act(async () => { root.render(createElement(TopBar)); });
  cleanup = async () => {
    await act(async () => { root.unmount(); });
    dom.window.close();
  };
  return { container, dom };
}

describe("responsive workflow actions", () => {
  it("keeps secondary workflow actions available in the compact actions popover", async () => {
    const { container, dom } = await mountTopBar();
    const trigger = container.querySelector<HTMLButtonElement>('[aria-label="More workflow actions"]')!;
    await act(async () => { trigger.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })); });
    const menu = container.querySelector('[aria-label="Additional workflow actions"]');
    expect(menu).not.toBeNull();
    expect(menu?.getAttribute("role")).toBe("dialog");
    expect(trigger.getAttribute("aria-controls")).toBe(menu?.id);
    expect(menu?.textContent).toContain("Workflow name");
    expect(menu?.textContent).toContain("Cheap.dev price catalog");
    expect(menu?.textContent).toContain("Templates");
    expect(menu?.textContent).toContain("Library");
    expect(menu?.textContent).toContain("Export workflow");
    expect(menu?.textContent).toContain("Import workflow");
    expect(menu?.textContent).toContain("Keyboard shortcuts");
  });

  it("closes on Escape and returns focus to the actions trigger", async () => {
    const { container, dom } = await mountTopBar();
    const trigger = container.querySelector<HTMLButtonElement>('[aria-label="More workflow actions"]')!;
    await act(async () => { trigger.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })); });
    await act(async () => {
      dom.window.document.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(container.querySelector('[aria-label="Additional workflow actions"]')).toBeNull();
    expect(dom.window.document.activeElement).toBe(trigger);
  });

  it("shows a live account balance in the top bar and persists the latest response", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ code: 0, data: { balance_usd: 2.34, coins: 71 } }), { status: 200 })));
    const { DEFAULT_BASE, readAccountBalanceCache } = await import("../src/lib/api");
    const { useStore } = await import("../src/lib/store");
    useStore.getState().setApi("sk_topbar_test", DEFAULT_BASE);
    const { container } = await mountTopBar();
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 25)); });
    const balance = container.querySelector<HTMLButtonElement>('button[aria-label^="Cheap.dev balance"]')!;
    expect(balance.textContent).toContain("$2.34");
    expect(readAccountBalanceCache()).toMatchObject({ balanceUsd: 2.34, coins: 71 });
  });
});
