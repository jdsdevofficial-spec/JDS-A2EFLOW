import { afterEach, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";

let cleanup: (() => Promise<void>) | null = null;

afterEach(async () => {
  await cleanup?.();
  cleanup = null;
});

async function mountFrame(props: { src: string; kind: "image" | "video"; max?: number }) {
  const dom = new JSDOM("<div id='root'></div>", { url: "http://localhost/canvas", pretendToBeVisual: true });
  const g = globalThis as any;
  g.window = dom.window;
  g.document = dom.window.document;
  g.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
  g.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
  g.IS_REACT_ACT_ENVIRONMENT = true;
  const { MediaFrame } = await import("../src/components/MediaFrame");
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  await act(async () => { root.render(createElement(MediaFrame, props)); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  cleanup = async () => {
    await act(async () => { root.unmount(); });
    dom.window.close();
  };
  return { dom, container };
}

describe("media preview loading and recovery", () => {
  it("shows loading, useful failure recovery, retry, and image dimensions", async () => {
    const { dom, container } = await mountFrame({ src: "https://cdn.test/frame.webp", kind: "image", max: 320 });
    expect(container.textContent).toContain("Loading preview");

    let image = container.querySelector("img")!;
    await act(async () => { image.dispatchEvent(new dom.window.Event("error")); });
    const error = container.querySelector('[aria-label="image preview unavailable"]')!;
    expect(error.textContent).toContain("Couldn't load this image preview");
    expect(error.querySelector('a[href="https://cdn.test/frame.webp"]')?.textContent).toBe("Open original");

    await act(async () => { (error.querySelector("button") as HTMLButtonElement).click(); });
    image = container.querySelector("img")!;
    expect(container.textContent).toContain("Loading preview");
    Object.defineProperty(image, "naturalWidth", { configurable: true, value: 1280 });
    Object.defineProperty(image, "naturalHeight", { configurable: true, value: 720 });
    await act(async () => { image.dispatchEvent(new dom.window.Event("load")); });
    expect(container.querySelector('[aria-label="Media dimensions 1280 by 720"]')?.textContent).toContain("1280 × 720");
    expect(container.querySelector('[aria-label="image preview unavailable"]')).toBeNull();
  });

  it("offers a recovery path when a video cannot load", async () => {
    const { dom, container } = await mountFrame({ src: "https://cdn.test/clip.webm", kind: "video", max: 320 });
    expect(container.textContent).toContain("Loading preview");
    const video = container.querySelector("video")!;
    await act(async () => { video.dispatchEvent(new dom.window.Event("error")); });
    expect(container.querySelector('[aria-label="video preview unavailable"]')?.textContent).toContain("Couldn't load this video preview");
  });
});
