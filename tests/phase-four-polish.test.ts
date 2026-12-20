import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";

let dom: JSDOM;
let root: Root | undefined;
let container: HTMLElement;

afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  dom?.window.close();
  vi.useRealTimers();
});

async function mount() {
  dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", { url: "http://localhost/canvas", pretendToBeVisual: true });
  const g = globalThis as any;
  g.window = dom.window;
  g.document = dom.window.document;
  g.localStorage = dom.window.localStorage;
  g.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
  g.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
  g.IS_REACT_ACT_ENVIRONMENT = true;
  container = dom.window.document.getElementById("root")!;
  root = createRoot(container);
  return { dom, container, root };
}

describe("Phase 4 visual polish and performance foundations", () => {
  it("uses one shared, theme-aware empty-state component", async () => {
    const { container, root } = await mount();
    const { EmptyState } = await import("../src/components/ui");
    await act(async () => {
      root.render(createElement(EmptyState, {
        title: "Nothing to preview yet",
        description: "Connect a model output here.",
        icon: createElement("span", null, "◇"),
      }));
    });
    const state = container.querySelector(".a2e-empty-state")!;
    expect(state.textContent).toContain("Nothing to preview yet");
    expect(state.textContent).toContain("Connect a model output here.");
    expect(state.querySelector("[aria-hidden=true]")?.textContent).toBe("◇");
  });

  it("gives notifications theme tokens and an accessible dismiss action", async () => {
    const { container, root } = await mount();
    const { useStore } = await import("../src/lib/store");
    const { Toasts } = await import("../src/components/Overlays");
    useStore.setState({ toasts: [{ id: "polish-toast", msg: "Could not save", kind: "err" }] });
    await act(async () => { root.render(createElement(Toasts)); });
    const toast = container.querySelector('[role="alert"][data-kind="err"]')!;
    expect(toast.textContent).toContain("Could not save");
    const dismiss = toast.querySelector<HTMLButtonElement>("button[aria-label]")!;
    expect(dismiss.getAttribute("aria-label")).toBe("Dismiss notification: Could not save");
    await act(async () => dismiss.click());
    expect(useStore.getState().toasts.some((item) => item.id === "polish-toast")).toBe(false);
    expect(container.querySelector("[data-kind=err]")).toBeNull();
  });

  it("keeps error notifications visible longer than routine feedback", async () => {
    vi.useFakeTimers();
    const { useStore } = await import("../src/lib/store");
    useStore.setState({ toasts: [] });
    useStore.getState().toast("Provider failed", "err");
    expect(useStore.getState().toasts).toHaveLength(1);
    vi.advanceTimersByTime(4500);
    expect(useStore.getState().toasts).toHaveLength(1);
    vi.advanceTimersByTime(4500);
    expect(useStore.getState().toasts).toHaveLength(0);
  });

  it("loads generated image previews with low priority and asynchronous decoding", async () => {
    const { container, root } = await mount();
    const { MediaFrame } = await import("../src/components/MediaFrame");
    await act(async () => { root.render(createElement(MediaFrame, { src: "https://cdn.test/result.webp", kind: "image", max: 320 })); });
    const image = container.querySelector("img")!;
    expect(image.getAttribute("loading")).toBe("lazy");
    expect(image.getAttribute("decoding")).toBe("async");
    expect(image.getAttribute("fetchpriority")).toBe("low");
  });

  it("keeps modal size fallbacks ordered and notification colors theme-token based", () => {
    const css = readFileSync(new URL("../src/styles/globals.css", import.meta.url), "utf8");
    expect(css).toContain(".a2e-modal-size { max-height: 88vh; max-height: 88dvh; }");
    expect(css).toContain('.a2e-toast[data-kind="ok"]');
    expect(css).toContain('color: var(--c-ok);');
    expect(css).toContain('.a2e-toast[data-kind="err"]');
    expect(css).toContain('color: var(--c-danger);');
    expect(css).toContain('.a2e-toast[data-kind="info"]');
  });
});
