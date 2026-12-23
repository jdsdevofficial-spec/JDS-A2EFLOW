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

describe("landing workflow provider labels", () => {
  it("labels the image and video steps by provider and calls the result an illustrative preview", async () => {
    const dom = new JSDOM("<div id='root'></div>", { url: "http://localhost/", pretendToBeVisual: true });
    const globals = globalThis as any;
    globals.window = dom.window;
    globals.document = dom.window.document;
    globals.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
    globals.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
    globals.IS_REACT_ACT_ENVIRONMENT = true;

    const { WorkflowShowcase } = await import("../src/components/Landing/WorkflowShowcase");
    const container = dom.window.document.getElementById("root")!;
    const root = createRoot(container);
    await act(async () => {
      root.render(createElement(WorkflowShowcase, { modelNames: {
        "a2e-image": "A2E Image",
        "a2e-video": "A2E Video",
        upscale: "AI Upscale V2",
      } }));
    });

    const pipelineTab = [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
      .find((tab) => tab.textContent?.includes("Creative pipeline"))!;
    expect(pipelineTab.getAttribute("aria-selected")).toBe("true");

    expect(container.textContent).toContain("Powered by · a2e.ai");
    expect(container.textContent).toContain("Powered by · cheap.dev");
    expect(container.textContent).toContain("Final output preview");
    expect(container.textContent).toContain("Illustrative");

    await act(async () => { root.unmount(); });
    dom.window.close();
    cleanup = null;
  });
});
