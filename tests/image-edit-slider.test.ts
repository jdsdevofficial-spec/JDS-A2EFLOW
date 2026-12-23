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
});

function pointerEvent(dom: JSDOM, type: string, pointerId: number, clientX: number) {
  const event = new dom.window.Event(type, { bubbles: true, cancelable: true });
  Object.defineProperties(event, {
    pointerId: { value: pointerId },
    clientX: { value: clientX },
    button: { value: 0 },
  });
  return event;
}

describe("image edit comparison slider", () => {
  it("moves the reveal divider when the photo itself is dragged", async () => {
    const dom = new JSDOM("<div id='root'></div>", { url: "http://localhost/", pretendToBeVisual: true });
    const globals = globalThis as any;
    globals.window = dom.window;
    globals.document = dom.window.document;
    globals.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
    globals.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
    globals.IS_REACT_ACT_ENVIRONMENT = true;

    const { ImageEditSlider } = await import("../src/components/Landing/ImageEditSlider");
    const { MODEL_IMAGE_SHOWCASE } = await import("../src/components/Landing/model-image-showcase-data");
    const reference = MODEL_IMAGE_SHOWCASE.find((image) => image.id === "flux-01")!;
    const variant = MODEL_IMAGE_SHOWCASE.find((image) => image.id === "flux-02")!;
    const container = dom.window.document.getElementById("root")!;
    const root = createRoot(container);
    await act(async () => {
      root.render(createElement(ImageEditSlider, {
        reference,
        variants: [variant],
        title: "FLUX car color edit",
        description: "Compare blue and orange.",
        sliderLabel: "Compare car colors",
      }));
    });
    const surface = container.querySelector<HTMLElement>('[data-testid="image-comparison-surface"]')!;
    surface.getBoundingClientRect = () => ({ left: 100, right: 300, top: 0, bottom: 100, width: 200, height: 100, x: 100, y: 0, toJSON() {} });
    surface.setPointerCapture = vi.fn();
    surface.hasPointerCapture = vi.fn(() => false);
    surface.releasePointerCapture = vi.fn();

    await act(async () => { surface.dispatchEvent(pointerEvent(dom, "pointerdown", 9, 150)); });
    await act(async () => { surface.dispatchEvent(pointerEvent(dom, "pointermove", 9, 250)); });

    expect(container.querySelector<HTMLInputElement>('input[type="range"]')?.value).toBe("75");
    expect(container.querySelector<HTMLElement>('[aria-hidden="true"]')?.style.left).toBe("75%");
    expect(surface.setPointerCapture).toHaveBeenCalledWith(9);

    await act(async () => { root.unmount(); });
    dom.window.close();
    cleanup = null;
  });
});
