import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";

/**
 * Editorial review #7 — demo progress.
 *
 * The demo's loading screen must show progress instead of a promise (staged
 * copy + a Retry control), a failed canvas load must land on a lightweight
 * sample fallback rather than a dead frame, and a ?setup= deep link must
 * survive both: the pendingSetup slot is only taken when the canvas actually
 * mounts, so a retry re-applies it.
 */

const dom = new JSDOM("<div id='root'></div>", { url: "http://localhost/demo", pretendToBeVisual: true });
const g = globalThis as any;
g.IS_REACT_ACT_ENVIRONMENT = true;
g.window = dom.window;
g.document = dom.window.document;
g.localStorage = dom.window.localStorage;

function render(el: React.ReactElement) {
  const container = dom.window.document.createElement("div");
  dom.window.document.body.appendChild(container);
  const root = createRoot(container);
  return {
    container,
    async mount() {
      await act(async () => { root.render(el); });
    },
    async unmount() {
      await act(async () => { root.unmount(); });
      container.remove();
    },
  };
}

const click = async (el: Element) => {
  await act(async () => { (el as HTMLElement).click(); });
};

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the ?setup= deep-link slot", () => {
  it("hands its preset id over exactly once, so a retry can queue it again", async () => {
    const { setPendingSetup, takePendingSetup } = await import("../src/lib/pendingSetup");
    setPendingSetup("compare-samples");
    expect(takePendingSetup()).toBe("compare-samples");
    // Taken once: the canvas that consumed it must not re-apply on every effect run…
    expect(takePendingSetup()).toBeNull();
    // …but a failed load never took it, so the retry queues the same link again.
    setPendingSetup("compare-samples");
    expect(takePendingSetup()).toBe("compare-samples");
  });
});

describe("the demo loading screen", () => {
  it("advances through timed stages and offers Retry once the load has stalled", async () => {
    vi.useFakeTimers();
    const { DemoLoading } = await import("../src/components/DemoCanvasLoader");
    const retry = vi.fn();
    const r = render(createElement(DemoLoading, { onRetry: retry }));
    await r.mount();

    // Stage one: the promise, still fresh.
    expect(r.container.textContent).toContain("Loading the demo canvas…");
    expect(r.container.querySelector("button")).toBeNull();

    await act(async () => { vi.advanceTimersByTime(4_500); });
    expect(r.container.textContent).toContain("Still loading");
    expect(r.container.querySelector("button")).toBeNull();

    // Past the stall threshold: stage three + the retry control.
    await act(async () => { vi.advanceTimersByTime(8_000); });
    expect(r.container.textContent).toContain("Taking longer than usual");
    const retryBtn = [...r.container.querySelectorAll("button")].find((b) =>
      (b.textContent ?? "").includes("Retry loading"),
    );
    expect(retryBtn).toBeTruthy();
    await click(retryBtn!);
    expect(retry).toHaveBeenCalledTimes(1);

    await r.unmount();
  });
});

describe("a failed demo canvas load", () => {
  it("falls back to the sample panel with a working Retry instead of a dead frame", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { DemoBoundary } = await import("../src/components/DemoCanvasLoader");
    const retry = vi.fn();
    const Boom = () => {
      throw new Error("chunk exploded");
    };
    const r = render(
      createElement(DemoBoundary, { onRetry: retry, children: createElement(Boom) }),
    );
    await r.mount();

    // Lightweight sample: the real product's still, an explanation, both exits.
    expect(r.container.textContent).toContain("could not finish loading");
    expect(r.container.querySelector('img[src="/showcase/canvas-hero.png"]')).toBeTruthy();
    const retryBtn = [...r.container.querySelectorAll("button")].find((b) =>
      (b.textContent ?? "").includes("Retry loading"),
    );
    expect(retryBtn).toBeTruthy();
    await click(retryBtn!);
    expect(retry).toHaveBeenCalledTimes(1);
    // The fallback offers a way home, not just a retry loop.
    const home = [...r.container.querySelectorAll("a")].find((a) =>
      (a.textContent ?? "").includes("Back to landing"),
    );
    expect(home?.getAttribute("href")).toBe("/");

    await r.unmount();
  });
});
