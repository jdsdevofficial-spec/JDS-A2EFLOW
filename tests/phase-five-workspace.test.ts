import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("Phase 5 canvas workspace hierarchy", () => {
  it("groups canvas actions by interaction, arrangement, and preferences", () => {
    const source = readFileSync(new URL("../src/components/Canvas.tsx", import.meta.url), "utf8");
    expect(source).toContain('role="toolbar" aria-label="Canvas tools"');
    expect(source).toContain('role="group" aria-label="Canvas interaction"');
    expect(source).toContain('role="group" aria-label="Arrange canvas"');
    expect(source).toContain('role="group" aria-label="Canvas preferences"');
    expect(source).toContain('aria-label="Fit canvas to view"');
    expect(source).toContain('aria-label="Auto-layout left to right"');
    expect(source).toContain('aria-label="Tidy nodes in a grid"');
  });

  it("keeps the canvas dock scrollable and touch-friendly on narrow screens", () => {
    const css = readFileSync(new URL("../src/styles/globals.css", import.meta.url), "utf8");
    expect(css).toContain(".a2e-canvas-tools-panel .a2e-floating-bar");
    expect(css).toContain("overscroll-behavior-x: contain;");
    expect(css).toContain("-webkit-overflow-scrolling: touch;");
    expect(css).toContain("min-width: 36px;");
    expect(css).toContain("@media (max-width: 480px)");
  });

  it("keeps side-panel tabs reachable with larger touch targets", () => {
    const source = readFileSync(new URL("../src/components/RightPanel.tsx", import.meta.url), "utf8");
    expect(source).toContain('aria-label="Workflow side panel"');
    expect(source).toContain("overflow-x-auto overscroll-x-contain");
    expect(source).toContain("h-10 min-w-[58px] flex-none");
    expect(source).toContain('aria-label="Close side panel"');
  });
});
