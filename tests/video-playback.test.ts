import { describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";

/**
 * "Do not loop the playback of the generated videos."
 *
 * Every generated clip used to have `loop` set, so it restarted the moment it ended. In a grid of
 * twelve results that reads as one continuous mess, and — the part that actually costs something —
 * the final frame, which is how you judge a shot, was the one frame that never stayed on screen.
 *
 * This asserts on the **rendered `<video>` element** rather than on the source: `loop` is a DOM
 * property, and a caller passing it later would be invisible to a text assertion.
 */

function render(el: React.ReactElement) {
  const dom = new JSDOM("<div id='root'></div>", { pretendToBeVisual: true });
  const g = globalThis as any;
  g.IS_REACT_ACT_ENVIRONMENT = true;
  g.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  return {
    dom,
    container,
    async mount() { await act(async () => { root.render(el); }); await act(async () => { await new Promise((r) => setTimeout(r, 20)); }); },
    async unmount() { await act(async () => { root.unmount(); }); },
  };
}

const results = [
  { type: "video" as const, url: "https://cdn.test/a.mp4" },
  { type: "video" as const, url: "https://cdn.test/b.mp4" },
];

describe("a generated video plays once", () => {
  it("renders every result video without a loop", async () => {
    const { ResultView } = await import("../src/components/MediaView");
    const r = render(createElement(ResultView, { results: results as any, color: "#fff" }));
    await r.mount();
    const videos = [...r.container.querySelectorAll("video")];
    expect(videos.length).toBe(2);
    for (const v of videos) {
      // `loop` must be false and the attribute must be absent — some browsers honour the attribute
      // even after the property is cleared.
      expect(v.loop).toBe(false);
      expect(v.hasAttribute("loop")).toBe(false);
    }
    await r.unmount();
  });

  it("still gives each clip controls, so it can be replayed on demand", async () => {
    const { ResultView } = await import("../src/components/MediaView");
    const r = render(createElement(ResultView, { results: results as any, color: "#fff" }));
    await r.mount();
    const v = r.container.querySelector("video")!;
    expect(v.hasAttribute("controls")).toBe(true);
    // Not muted: these are finished shots, not autoplaying previews.
    expect(v.hasAttribute("autoplay")).toBe(false);
    expect(r.container.querySelector('button[title="View"]')).not.toBeNull();
    await r.unmount();
  });

  it("ignores a caller that asks for a loop — one place decides", async () => {
    // MediaFrame is the only component that renders a clip, so pinning the rule there means a new
    // caller cannot reintroduce the behaviour without deleting the guard.
    const { MediaFrame } = await import("../src/components/MediaFrame");
    const r = render(createElement(MediaFrame, { src: "https://cdn.test/c.mp4", kind: "video", max: 300, videoProps: { controls: true, loop: true } as any }));
    await r.mount();
    const v = r.container.querySelector("video")!;
    expect(v.loop).toBe(false);
    expect(v.hasAttribute("loop")).toBe(false);
    await r.unmount();
  });

  it("stops on the last frame when the clip ends, instead of sitting at zero", async () => {
    const { MediaFrame } = await import("../src/components/MediaFrame");
    const r = render(createElement(MediaFrame, { src: "https://cdn.test/d.mp4", kind: "video", max: 300 }));
    await r.mount();
    const v = r.container.querySelector("video") as HTMLVideoElement;
    // jsdom has no media engine, so pin the two things the handler uses.
    Object.defineProperty(v, "duration", { value: 5, configurable: true });
    let paused = false;
    v.pause = () => { paused = true; };
    await act(async () => { v.dispatchEvent(new r.dom.window.Event("ended")); });
    expect(paused).toBe(true);
    // 4.95s, not 5.0s: an exact seek past the last frame shows black in some browsers.
    expect(v.currentTime).toBeCloseTo(4.95, 2);
    await r.unmount();
  });
});
