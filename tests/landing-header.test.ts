import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: any) => createElement("a", { href, ...props }, children),
}));

let cleanup: (() => Promise<void>) | null = null;

afterEach(async () => {
  await cleanup?.();
  cleanup = null;
});

async function mountHeader(authEnabled = true) {
  const dom = new JSDOM("<div id='root'></div>", { url: "http://localhost/", pretendToBeVisual: true });
  const g = globalThis as any;
  g.window = dom.window;
  g.document = dom.window.document;
  g.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
  g.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
  g.IS_REACT_ACT_ENVIRONMENT = true;
  const { LandingHeader } = await import("../src/components/Landing/Header");
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  await act(async () => { root.render(createElement(LandingHeader, { authEnabled })); });
  cleanup = async () => {
    await act(async () => { root.unmount(); });
    dom.window.close();
  };
  return { dom, container };
}

describe("landing mobile navigation", () => {
  it("opens the shared navigation links and includes sign-in on mobile", async () => {
    const { container } = await mountHeader(true);
    const trigger = container.querySelector<HTMLButtonElement>('[aria-label="Open navigation menu"]')!;
    expect(trigger.getAttribute("aria-expanded")).toBe("false");

    await act(async () => { trigger.click(); });
    const menu = container.querySelector<HTMLElement>('[aria-label="Mobile navigation"]')!;
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(menu.querySelector('a[href="#tutorial"]')?.textContent).toBe("Workflow tour");
    expect(menu.querySelector('a[href="#demo"]')?.textContent).toBe("Demo");
    expect(menu.querySelector('a[href="#drive-showcases"]')?.textContent).toBe("Showcases");
    expect(menu.querySelector('a[href="#templates"]')?.textContent).toBe("Workflows");
    expect(menu.querySelector('a[href="/models"]')?.textContent).toBe("Models");
    expect(menu.querySelector('a[href="/pricing"]')?.textContent).toBe("Live rates");
    expect(menu.querySelector('a[href="/login"]')?.textContent).toBe("Sign in");
  });

  it("marks the current landing section for sighted and assistive-technology users", async () => {
    const { container } = await mountHeader();
    const demoLink = container.querySelector<HTMLAnchorElement>('a[href="#demo"]')!;
    await act(async () => { demoLink.click(); });
    expect(demoLink.getAttribute("aria-current")).toBe("location");
    expect(demoLink.className).toContain("font-semibold");
  });

  it("closes on Escape and returns focus to the menu toggle", async () => {
    const { dom, container } = await mountHeader();
    const trigger = container.querySelector<HTMLButtonElement>('[aria-label="Open navigation menu"]')!;
    await act(async () => { trigger.click(); });
    await act(async () => {
      dom.window.document.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(container.querySelector('[aria-label="Mobile navigation"]')).toBeNull();
    expect(dom.window.document.activeElement).toBe(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  });

  it("closes after choosing a link or clicking outside, and omits sign-in when disabled", async () => {
    const { dom, container } = await mountHeader(false);
    const trigger = container.querySelector<HTMLButtonElement>('[aria-label="Open navigation menu"]')!;
    await act(async () => { trigger.click(); });
    const menu = container.querySelector<HTMLElement>('[aria-label="Mobile navigation"]')!;
    expect(menu.querySelector('a[href="/login"]')).toBeNull();
    await act(async () => { menu.querySelector<HTMLAnchorElement>('a[href="#demo"]')!.click(); });
    expect(container.querySelector('[aria-label="Mobile navigation"]')).toBeNull();

    await act(async () => { trigger.click(); });
    await act(async () => {
      dom.window.document.body.dispatchEvent(new dom.window.Event("pointerdown", { bubbles: true }));
    });
    expect(container.querySelector('[aria-label="Mobile navigation"]')).toBeNull();
  });
});
