import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";

/**
 * The panel reflects results made on the a2e site — without a click.
 *
 * Account history is a snapshot taken when the panel first opened. The report was "there are
 * clearly new videos in the a2e site" with a panel still showing the older scan: the user had
 * generated on the a2e site in another browser tab while the app stayed open. The panel now
 * re-scans by itself when the browser tab comes back to the foreground and the snapshot is
 * over a minute old — and says when it last scanned, so it is never silently stale.
 */

const calls: string[] = [];

vi.mock("../src/lib/api", () => ({
  DEFAULT_BASE: "https://cheap.dev",
  a2e: vi.fn(async (path: string) => {
    calls.push(path);
    return { data: { records: [] } };
  }),
  A2EError: class extends Error { status = 404; },
  auth: { baseUrl: "https://api.test", key: "k" },
  downloadUrl: vi.fn(),
  guessType: () => "image",
  looksLikeMedia: () => true,
  sleep: async () => undefined,
  probeDuration: async () => 5,
  probeImage: async () => ({ w: 1024, h: 1024 }),
  probeAudioSeconds: async () => 5,
  featurePricing: async () => ({ prices: {} }),
  quote: async () => ({ coins: 25 }),
  uploadFile: vi.fn(async () => "https://cdn.test/upload.png"),
  setAuth: vi.fn(),
}));

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("the Downloads panel picks up results made elsewhere", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("re-scans when the tab comes back to the foreground and the snapshot is stale", async () => {
    // Only Date is faked: the scan's own pacing timers must keep running in real time.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-08T12:00:00Z"));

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
    // First scan: the panel walks every model family once on open.
    await act(async () => { await wait(5000); });

    const text = container.textContent ?? "";
    expect(text).toContain("from history");
    expect(text).toContain("scanned");
    const afterFirst = calls.length;
    expect(afterFirst).toBeGreaterThan(0);

    // Back to the tab within the freshness window: the snapshot stands, no re-scan.
    await act(async () => {
      (globalThis as any).document.dispatchEvent(new Event("visibilitychange"));
      await wait(300);
    });
    expect(calls.length).toBe(afterFirst);

    // Five minutes pass — results made on the a2e site in the meantime. Coming back now
    // re-scans by itself.
    vi.setSystemTime(new Date("2026-12-08T12:05:00Z"));
    await act(async () => {
      (globalThis as any).document.dispatchEvent(new Event("visibilitychange"));
      await wait(5000);
    });
    expect(calls.length).toBeGreaterThan(afterFirst);

    await act(async () => { root.unmount(); });
    dom.window.close();
  }, 30_000);
});
