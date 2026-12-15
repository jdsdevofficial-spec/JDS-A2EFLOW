/**
 * Pins for the HappyWan showcase modal ("new model just dropped").
 *
 * The video is the owner's real 15-second 1080P HappyWan output, labelled
 * "Actual HappyWan model output" — never "sample" — and the modal must render no
 * video block at all while the file is absent (no empty frame, no fabrication).
 */
import { describe, expect, it } from "vitest";
import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { ReactFlowProvider } from "@xyflow/react";

const dom = new JSDOM("<div id='root'></div>", { pretendToBeVisual: true, url: "http://localhost/" });
const g = globalThis as any;
g.window = dom.window;
g.document = dom.window.document;
Object.defineProperty(g, "navigator", { value: dom.window.navigator, configurable: true });
g.HTMLElement = dom.window.HTMLElement;
g.Element = dom.window.Element;
g.Event = dom.window.Event;
g.MouseEvent = dom.window.MouseEvent;
g.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
g.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);

import { useStore } from "../src/lib/store";
import { HappyWanShowcase, HAPPYWAN_SHOWCASE_URL } from "../src/components/HappyWanShowcase";
import { getDef } from "../src/lib/registry";

async function mount(el: any) {
  const container = dom.window.document.createElement("div");
  dom.window.document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(createElement(ReactFlowProvider, null, el));
  });
  return container;
}

describe("the HappyWan showcase modal", () => {
  it("ships the provided HappyWan showcase video at its expected public URL", () => {
    const asset = resolve(process.cwd(), "public", HAPPYWAN_SHOWCASE_URL.slice(1));
    expect(existsSync(asset)).toBe(true);
    expect(statSync(asset).size).toBeGreaterThan(1_000_000);
  });

  it("labels the real output exactly and shows the model facts", async () => {
    const c = await mount(createElement(HappyWanShowcase as any, { mediaUrl: HAPPYWAN_SHOWCASE_URL }));
    const text = c.textContent ?? "";
    // The exact-output rule: never "sample", always identify the actual HappyWan model output.
    expect(text).toContain("Actual HappyWan model output");
    expect(text).not.toMatch(/sample/i);
    expect(text).toContain("HappyWan · 15 seconds · 1080P");
    expect(text).toContain("Five modes");
    expect(text).toContain("2–45 seconds");
    const video = c.querySelector("video");
    expect(video).not.toBeNull();
    expect(video!.getAttribute("src")).toBe(HAPPYWAN_SHOWCASE_URL);
  });

  it("renders no video block while the output file is absent", async () => {
    const c = await mount(createElement(HappyWanShowcase as any, { mediaUrl: null }));
    expect(c.querySelector("video")).toBeNull();
    expect(c.textContent ?? "").not.toContain("Actual HappyWan model output");
    // The modal still works as an announcement.
    expect(c.textContent ?? "").toContain("HappyWan just dropped");
  });

  it("adds the HappyWan node to the canvas from the CTA", async () => {
    useStore.setState({ nodes: [], edges: [], runtime: {}, modal: "happywan" } as any);
    const c = await mount(createElement(HappyWanShowcase as any, { mediaUrl: null }));
    const btn = Array.from(c.querySelectorAll("button")).find((b) => b.textContent?.includes("Add HappyWan"))!;
    expect(btn).toBeTruthy();
    await act(async () => {
      btn.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    });
    const nodes = useStore.getState().nodes;
    expect(nodes).toHaveLength(1);
    expect(nodes[0].type).toBe("model");
    expect((nodes[0].data as any).modelId).toBe("happy-wan");
    expect(useStore.getState().modal).toBeNull();
  });

  it("is the def the CTA wires up", () => {
    expect(getDef("happy-wan")!.name).toBe("HappyWan");
  });
});
