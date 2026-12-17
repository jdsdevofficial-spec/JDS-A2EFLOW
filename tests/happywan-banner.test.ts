/**
 * Pins for the landing-page HappyWan running banner: an always-visible
 * marquee on the hero whose copy follows the exact-output rule (the clip is
 * the owner's real output — "actual HappyWan model output", never "sample"),
 * auto-opens the HappyWan showcase modal once per session on load, and clicking
 * anywhere on it re-opens the same showcase modal anytime.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<div id='root'></div>", { pretendToBeVisual: true, url: "http://localhost/" });
const g = globalThis as any;
g.window = dom.window;
g.document = dom.window.document;
Object.defineProperty(g, "navigator", { value: dom.window.navigator, configurable: true });
g.HTMLElement = dom.window.HTMLElement;
g.Element = dom.window.Element;
g.Event = dom.window.Event;
g.MouseEvent = dom.window.MouseEvent;
g.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
g.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);

import { useStore } from "../src/lib/store";
import { HAPPYWAN_LANDING_SESSION_KEY, HappyWanBanner } from "../src/components/Landing/HappyWanBanner";

const unmounts: Array<() => Promise<void>> = [];

async function mount(el: any) {
  const container = dom.window.document.createElement("div");
  dom.window.document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(createElement(el));
  });
  const unmount = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  unmounts.push(unmount);
  return { container, unmount };
}

beforeEach(() => {
  dom.window.sessionStorage.clear();
  useStore.getState().set({ modal: null });
});

afterEach(async () => {
  while (unmounts.length) await unmounts.pop()!();
  useStore.getState().set({ modal: null });
});

describe("the landing HappyWan running banner", () => {
  it("runs as a marquee with truthful copy and no media of its own", async () => {
    dom.window.sessionStorage.setItem(HAPPYWAN_LANDING_SESSION_KEY, "1");
    const { container: c } = await mount(HappyWanBanner);
    expect(useStore.getState().modal).toBeNull(); // stays closed once seen this session
    // The running track holds the content twice for the seamless -50% loop.
    const track = c.querySelector(".a2e-marquee");
    expect(track).toBeTruthy();
    expect(track!.children.length).toBe(2);
    const text = c.textContent ?? "";
    expect(text).toContain("HappyWan just dropped");
    expect(text).toContain("actual HappyWan model output");
    expect(text).toContain("15-second 1080P");
    expect(text).not.toMatch(/sample/i);
    // The banner itself renders no media — the real clip plays in the modal.
    expect(c.querySelector("video")).toBeNull();
  });

  it("auto-opens once per session on load and does not reopen after closing in the same session", async () => {
    const first = await mount(HappyWanBanner);
    await act(async () => {
      await import("../src/components/Landing/HappyWanShowcaseHost");
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(dom.window.sessionStorage.getItem(HAPPYWAN_LANDING_SESSION_KEY)).toBe("1");
    expect(useStore.getState().modal).toBe("happywan");
    expect(dom.window.document.body.textContent ?? "").toContain("Add HappyWan to canvas");

    await act(async () => {
      useStore.getState().set({ modal: null });
    });
    await first.unmount();
    expect(dom.window.document.body.textContent ?? "").not.toContain("Add HappyWan to canvas");

    // Same session reload: stays closed.
    const second = await mount(HappyWanBanner);
    expect(useStore.getState().modal).toBeNull();
    await second.unmount();

    // New session: opens again.
    dom.window.sessionStorage.clear();
    const third = await mount(HappyWanBanner);
    expect(useStore.getState().modal).toBe("happywan");
    expect(dom.window.sessionStorage.getItem(HAPPYWAN_LANDING_SESSION_KEY)).toBe("1");
    await third.unmount();
  });

  it("does not override another open modal or consume the session flag", async () => {
    useStore.getState().set({ modal: "key" });
    await mount(HappyWanBanner);
    expect(useStore.getState().modal).toBe("key");
    expect(dom.window.sessionStorage.getItem(HAPPYWAN_LANDING_SESSION_KEY)).toBeNull();
  });

  it("opens the HappyWan showcase modal when clicked, and closes again", async () => {
    dom.window.sessionStorage.setItem(HAPPYWAN_LANDING_SESSION_KEY, "1");
    const { container: c } = await mount(HappyWanBanner);
    const btn = c.querySelector("button")!;
    await act(async () => {
      btn.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
      // the showcase chunk loads lazily; warm the cache and flush
      await import("../src/components/Landing/HappyWanShowcaseHost");
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(useStore.getState().modal).toBe("happywan");
    const body = dom.window.document.body.textContent ?? "";
    // Modal-only strings (the marquee has none of these): the facts block and
    // the CTA. The "Actual HappyWan model output" caption lives inside the video
    // block, which the modal keeps hidden while no media is present.
    expect(body).toContain("Text · Image (first & last frame) · Reference · Edit · Extend");
    expect(body).toContain("Add HappyWan to canvas");
    // The modal must portal to document.body — rendered inside the hero's
    // stacking context (`relative z-10`), later landing sections painted over
    // it ("showcase on the lower layer").
    expect(c.textContent).not.toContain("Add HappyWan to canvas");
    expect(
      [...dom.window.document.body.children].some(
        (el: Element) => el !== c && (el.textContent ?? "").includes("Add HappyWan to canvas"),
      ),
    ).toBe(true);
    await act(async () => {
      useStore.getState().set({ modal: null });
    });
    expect(dom.window.document.body.textContent ?? "").not.toContain("Add HappyWan to canvas");
  });
});
