import { describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";

/**
 * The report was "grok image finished files still not listed in history", and the panel is where that
 * was seen. The endpoint tests prove the right URL is asked and the parser tests prove the field is
 * read; this one proves a finished Grok image reaches the list on screen, with its reference photo
 * left out. Each earlier round passed its own unit test while the screen stayed empty, so the last
 * link in that chain is the one worth pinning.
 */
vi.mock("../src/lib/api", () => ({
  a2e: vi.fn(async (path: string) => {
    if (path !== "/v1/userGrokImage/list") throw new Error("Cannot GET " + path);
    return {
      data: {
        records: [
          {
            _id: "grok1",
            current_status: "completed",
            createdAt: new Date().toISOString(),
            coins: 12,
            params: { model: "grok-imagine-image" },
            input_images: ["https://cdn.test/reference.png"],
            image_url: "https://cdn.test/grok-finished.png",
          },
        ],
      },
    };
  }),
  A2EError: class extends Error { status = 404; },
  // The panel's download helper reads the base URL for hosted links.
  auth: { baseUrl: "https://api.test", key: "k" },
  downloadUrl: vi.fn(),
  guessType: () => "image",
  looksLikeMedia: () => true,
  sleep: async () => undefined,
}));

describe("a finished Grok image on the Downloads panel", () => {
  it("is listed, and its reference photo is not", async () => {
    const { useStore } = await import("../src/lib/store");
    const { DownloadsView } = await import("../src/components/DownloadsPanel");
    useStore.getState().load({ name: "t", edges: [], nodes: [] } as any, { force: true });
    useStore.getState().set({ apiKeySet: true, runtime: {} } as any);

    const dom = new JSDOM("<div id='root'></div>", { pretendToBeVisual: true });
    const g = globalThis as any;
    g.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
    g.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
    g.ResizeObserver = (dom.window as any).ResizeObserver ?? class { observe() {} unobserve() {} disconnect() {} };
    g.IS_REACT_ACT_ENVIRONMENT = true;
    const container = dom.window.document.getElementById("root")!;
    const root = createRoot(container);
    await act(async () => { root.render(createElement(DownloadsView)); });
    // The panel scans on open; give the scan time to walk every family.
    await act(async () => { await new Promise((r) => setTimeout(r, 4000)); });

    const text = container.textContent ?? "";
    expect(text).toContain("1 from history");
    expect(text).toContain("Images 1");
    expect(container.innerHTML).toContain("grok-finished.png");
    expect(container.innerHTML).not.toContain("reference.png");
    await act(async () => { root.unmount(); });
  }, 30_000);
});
