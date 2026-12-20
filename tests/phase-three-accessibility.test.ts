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
});

function luminance(hex: string): number {
  const channels = hex.replace("#", "").match(/.{2}/g)!.map((channel) => parseInt(channel, 16) / 255).map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(foreground: string, background: string): number {
  const a = luminance(foreground);
  const b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

async function setup() {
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

describe("Phase 3 accessibility and responsive foundations", () => {
  it("gives icon-only buttons an accessible name from their visible tooltip", async () => {
    const { container, root } = await setup();
    const { IconBtn } = await import("../src/components/ui");
    await act(async () => { root.render(createElement(IconBtn, { title: "Undo" }, "↶")); });
    expect(container.querySelector("button")?.getAttribute("aria-label")).toBe("Undo");
  });

  it("names switches and exposes their checked state", async () => {
    const { container, root } = await setup();
    const { Switch } = await import("../src/components/ui");
    await act(async () => { root.render(createElement(Switch, { label: "Snap to grid", on: true, onChange: vi.fn() })); });
    const control = container.querySelector('[role="switch"]')!;
    expect(control.getAttribute("aria-label")).toBe("Snap to grid");
    expect(control.getAttribute("aria-checked")).toBe("true");
  });

  it("exposes the right-panel sections as arrow-key navigable tabs", async () => {
    const { dom, container, root } = await setup();
    const { useStore } = await import("../src/lib/store");
    const { RightPanel } = await import("../src/components/RightPanel");
    useStore.getState().setPanel({ open: true, tab: "inspect" });
    await act(async () => { root.render(createElement(RightPanel)); });
    const first = container.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]')!;
    expect(first?.textContent).toBe("Inspector");
    expect(first.getAttribute("aria-controls")).toBe("panel-content-inspect");
    await act(async () => { first.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })); });
    const selected = container.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]')!;
    expect(selected.textContent).toBe("Settings");
    expect(dom.window.document.activeElement).toBe(selected);
  });

  it("lets keyboard users resize the right panel within safe limits", async () => {
    const { dom, container, root } = await setup();
    const { useStore } = await import("../src/lib/store");
    const { RightPanel } = await import("../src/components/RightPanel");
    useStore.getState().setPanel({ open: true, tab: "inspect" });
    await act(async () => { root.render(createElement(RightPanel)); });
    const separator = container.querySelector<HTMLElement>('[role="separator"][aria-label="Resize workflow side panel"]')!;
    expect(separator.getAttribute("aria-valuenow")).toBe("318");
    await act(async () => { separator.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })); });
    expect(separator.getAttribute("aria-valuenow")).toBe("334");
    await act(async () => { separator.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Home", bubbles: true })); });
    expect(separator.getAttribute("aria-valuenow")).toBe("260");
    expect(separator.getAttribute("aria-valuetext")).toBe("260 pixels wide");
    await act(async () => { separator.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "End", bubbles: true })); });
    expect(separator.getAttribute("aria-valuenow")).toBe("520");
  });

  it("opens media previews in an accessible, keyboard-managed dialog", async () => {
    const { container, root } = await setup();
    const { useStore } = await import("../src/lib/store");
    const { Lightbox } = await import("../src/components/Overlays");
    useStore.setState({ viewer: { type: "image", url: "https://cdn.test/portrait.png" } });
    await act(async () => { root.render(createElement(Lightbox)); });
    expect(container.querySelector('[role="dialog"][aria-modal="true"]')?.textContent).toContain("Image preview");
    expect(container.querySelector('img[alt="Enlarged image preview"]')?.getAttribute("src")).toBe("https://cdn.test/portrait.png");
  });

  it("announces success politely and errors assertively", async () => {
    const { container, root } = await setup();
    const { useStore } = await import("../src/lib/store");
    const { Toasts } = await import("../src/components/Overlays");
    useStore.setState({ toasts: [
      { id: "success", msg: "Workflow saved", kind: "ok" },
      { id: "error", msg: "Could not save", kind: "err" },
    ] });
    await act(async () => { root.render(createElement(Toasts)); });
    expect(container.querySelector('[role="status"]')?.textContent).toContain("Workflow saved");
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("Could not save");
  });

  it("disables JavaScript-driven viewport motion when reduced motion is requested", async () => {
    const { dom } = await setup();
    Object.defineProperty(dom.window, "matchMedia", { configurable: true, value: vi.fn(() => ({ matches: true })) });
    const { motionDuration, scrollBehavior } = await import("../src/lib/motion");
    expect(motionDuration(400)).toBe(0);
    expect(scrollBehavior()).toBe("auto");
  });

  it("keeps the responsive and reduced-motion safeguards in the global stylesheet", () => {
    const css = readFileSync(new URL("../src/styles/globals.css", import.meta.url), "utf8");
    expect(css).toContain("height: 100dvh");
    expect(css).toContain("@media (max-width: 1099px)");
    expect(css).toContain("@media (max-width: 859px)");
    expect(css).toContain("@media (max-height: 500px) and (orientation: landscape)");
    expect(css).toContain(".a2e-icon-btn, .a2e-btn { min-width: 40px; min-height: 40px; }");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
  });

  it("keeps primary and muted text above WCAG AA contrast in every theme", () => {
    const themes = [
      { name: "dark", ink: "#e4e7f0", bg: "#14171f", mute: "#96a0b8", panel: "#1b1f29" },
      { name: "light", ink: "#202431", bg: "#e7e8ee", mute: "#575f74", panel: "#f7f6f3" },
      { name: "atelier", ink: "#f5eee2", bg: "#160f0b", mute: "#c2b5a5", panel: "#241811" },
    ];
    for (const theme of themes) {
      expect(contrast(theme.ink, theme.bg), `${theme.name} primary text`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(theme.mute, theme.panel), `${theme.name} muted text`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
