import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";

vi.mock("next/image", () => ({
  default: (props: Record<string, unknown>) => createElement("img", {
    src: String(props.src ?? ""),
    alt: String(props.alt ?? ""),
    className: props.className,
  }),
}));

let cleanup: (() => Promise<void>) | null = null;

afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  vi.useRealTimers();
});

describe("stacked model image carousel", () => {
  it("advances every two seconds and reveals transparency labels when those samples become active", async () => {
    const dom = new JSDOM("<div id='root'></div>", { url: "http://localhost/", pretendToBeVisual: true });
    const globals = globalThis as any;
    globals.window = dom.window;
    globals.document = dom.window.document;
    globals.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
    globals.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
    globals.IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers();
    // The component intentionally uses window timers; point JSDOM at Vitest's clock.
    dom.window.setInterval = (globalThis.setInterval as any).bind(globalThis);
    dom.window.clearInterval = (globalThis.clearInterval as any).bind(globalThis);

    const { ModelImageGallery } = await import("../src/components/Landing/ModelImageGallery");
    const container = dom.window.document.getElementById("root")!;
    const root = createRoot(container);
    cleanup = async () => {
      await act(async () => { root.unmount(); });
      dom.window.close();
    };
    await act(async () => {
      root.render(createElement(ModelImageGallery));
    });

    const activeImage = () => container.querySelector<HTMLImageElement>('[aria-label="Stacked image carousel"] article.z-30 img');
    expect(activeImage()?.getAttribute("src")).toBe("/showcase/model-gallery/flux/01.webp");
    const carouselStage = container.querySelector('[aria-label="Stacked image carousel"]');
    const activeCard = container.querySelector('[aria-label="Stacked image carousel"] article.z-30');
    expect(carouselStage?.className).toContain("sm:h-[480px]");
    expect(carouselStage?.className).toContain("lg:h-[500px]");
    expect(activeCard?.className).toContain("max-w-[600px]");
    expect(Array.from(container.querySelectorAll("button")).some((button) =>
      /^(Play|Pause) carousel$/.test(button.getAttribute("aria-label") ?? ""),
    )).toBe(false);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(activeImage()?.getAttribute("src")).toBe("/showcase/model-gallery/flux/02.webp");

    // Commit the hover state before advancing the fake clock. Combining the
    // event and timer advance in one act batches React's state update until
    // after the interval callbacks, unlike a real browser event turn.
    await act(async () => {
      carouselStage!.dispatchEvent(new dom.window.MouseEvent("mouseover", { bubbles: true, relatedTarget: dom.window.document.body }));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });
    expect(activeImage()?.getAttribute("src")).toBe("/showcase/model-gallery/flux/02.webp");
    await act(async () => {
      carouselStage!.dispatchEvent(new dom.window.MouseEvent("mouseout", { bubbles: true, relatedTarget: dom.window.document.body }));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(activeImage()?.getAttribute("src")).toBe("/showcase/model-gallery/flux/03.webp");

    const seedreamFilter = Array.from(container.querySelectorAll("button"))
      .find((button) => button.textContent?.includes("Seedream 5.5"));
    expect(seedreamFilter).toBeTruthy();
    await act(async () => {
      seedreamFilter!.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    });
    expect(activeImage()?.getAttribute("src")).toBe("/showcase/model-gallery/seedream/01.webp");

    const gptFilter = Array.from(container.querySelectorAll("button"))
      .find((button) => button.textContent?.includes("GPT Image 2.6 Flare"));
    expect(gptFilter).toBeTruthy();
    await act(async () => {
      gptFilter!.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    });
    const modelCaption = container.querySelector('[aria-label="Stacked image carousel"] article.z-30 p');
    expect(modelCaption?.textContent).toBe("GPT Image 2.6 Flare");
    expect(modelCaption?.className).toContain("whitespace-normal");
    expect(modelCaption?.className).not.toContain("truncate");

    // Return to Seedream to exercise the two-second rotation and transparency badge.
    await act(async () => {
      seedreamFilter!.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(8000);
    });
    expect(activeImage()?.getAttribute("src")).toBe("/showcase/model-gallery/seedream/05.webp");
    expect(container.textContent).toContain("Transparent background");
    expect(activeImage()?.alt).toContain("transparent background");

  });
});
