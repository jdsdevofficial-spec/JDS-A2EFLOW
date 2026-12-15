import { describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";

/**
 * The landing's hero-proof slot (HeroShot) and the decision behind it.
 *
 * The empty box on the landing was this slot: the media `error` events it used
 * to hide itself could fire before hydration attached the handlers, so a
 * missing canvas-hero file left a big empty frame. The stage is now decided at
 * build time (heroStage) — no file, no block — with the error chain kept as a
 * runtime net. Both halves are pinned here.
 */

const dom = new JSDOM("<div id='root'></div>", { pretendToBeVisual: true, url: "http://localhost/" });
const g = globalThis as any;
g.window = dom.window;
g.document = dom.window.document;
Object.defineProperty(g, "navigator", { value: dom.window.navigator, configurable: true });
g.HTMLElement = dom.window.HTMLElement;
g.Element = dom.window.Element;
g.Event = dom.window.Event;
g.IS_REACT_ACT_ENVIRONMENT = true;

describe("heroStage", () => {
  it("shows the clip when it ships, the still when only that ships, and nothing at all otherwise", async () => {
    const { heroStage } = await import("../src/lib/heroShot");
    expect(heroStage(true, false)).toBe("video");
    expect(heroStage(true, true)).toBe("video");
    expect(heroStage(false, true)).toBe("image");
    // The regression pin: missing media used to render a big empty box.
    // No file means the block is never rendered at all.
    expect(heroStage(false, false)).toBe("none");
  });
});

describe("HeroShot", () => {
  it("renders the proof with its caption — and hides itself if the media fails at runtime", async () => {
    const { HeroShot } = await import("../src/components/HeroShot");
    const container = dom.window.document.createElement("div");
    dom.window.document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(createElement(HeroShot, { initial: "image" }));
    });
    expect(container.querySelector("figcaption")?.textContent).toContain("The real canvas");
    expect(container.querySelector("img")).toBeTruthy();
    // The runtime net: a failing media file must remove the block, not strand an empty frame.
    container.querySelector("img")!.dispatchEvent(new dom.window.Event("error"));
    await act(async () => {});
    expect(container.querySelector("figure")).toBeNull();
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });
});
