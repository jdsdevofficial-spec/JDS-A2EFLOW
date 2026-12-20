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

afterEach(async () => {
  const { setSimSpeed } = await import("../src/lib/demoRun");
  setSimSpeed(1);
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

describe("switching to a demo setup with unsaved edits", () => {
  it("applies the setup's output mapping only after the user confirms the switch", async () => {
    const { useStore } = await import("../src/lib/store");
    const { DEMO_PRESETS } = await import("../src/lib/demo-presets");
    const { setSimSpeed, simulateRunAll } = await import("../src/lib/demoRun");
    const preset = DEMO_PRESETS.find((item) => item.id === "a2e-chain-actual")!;
    const current = { name: "My edits", nodes: [{ id: "keep", type: "note", position: { x: 0, y: 0 }, data: { text: "unsaved" } }], edges: [] } as any;
    useStore.getState().load(current, { force: true });
    useStore.getState().set({ modal: "unsaved", pendingLoad: preset.build() });

    const { UnsavedModal } = await import("../src/components/UnsavedModal");
    const r = render(createElement(UnsavedModal));
    await r.mount();
    const switchButton = [...r.container.querySelectorAll("button")].find((button) => button.textContent?.includes("Switch without saving"))!;
    await click(switchButton);
    expect(useStore.getState().name).toBe(preset.build().name);

    setSimSpeed(0);
    await act(async () => { await simulateRunAll(); });
    const imageNode = useStore.getState().nodes.find((node) => node.type === "model" && node.data.modelId === "a2e-image")!;
    expect(useStore.getState().runtime[imageNode.id]?.results?.[0]).toMatchObject({
      url: expect.stringContaining("a2e-image-v3-output.jpg"),
      label: "Actual A2E model output",
    });
    expect(useStore.getState().log.some((entry) => entry.msg.includes("actual A2E model output"))).toBe(true);
    setSimSpeed(1);
    await r.unmount();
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
    const home = [...r.container.querySelectorAll("button")].find((button) =>
      (button.textContent ?? "").includes("Back to landing"),
    );
    expect(home).toBeTruthy();

    await r.unmount();
  });
});
