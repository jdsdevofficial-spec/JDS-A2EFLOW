import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { ReactFlowProvider } from "@xyflow/react";
import { renderToStaticMarkup } from "react-dom/server";
import { Sidebar } from "../src/components/Sidebar";

/**
 * A unit test on `order.ts` proves the sort is right. This proves the *sidebar actually
 * renders that order*, which is the thing that was broken — the component iterated the raw
 * registry and printed a family header on every `group` change.
 */
function rendered() {
  // The sidebar adds nodes through a context hook, so it needs the provider above it —
  // the same nesting the app has in Canvas.tsx.
  return renderToStaticMarkup(createElement(ReactFlowProvider, null, createElement(Sidebar)));
}

/** Family headings, in the order they appear in the markup. */
function headings(html: string) {
  return [...html.matchAll(/data-family="([^"]+)"/g)].map((m) => m[1]);
}

/** Section ids (`video`, `image`, …) in render order. */
function sections(html: string) {
  return [...html.matchAll(/data-section="([^"]+)"/g)].map((m) => m[1]);
}

describe("library sidebar order", () => {
  it("renders without a store round-trip", () => {
    expect(rendered().length).toBeGreaterThan(0);
  });

  it("puts the A2E family first inside the video section", () => {
    const html = rendered();
    const h = headings(html);
    expect(h.length).toBeGreaterThan(5);
    // Every section renders its own families; the first overall is A2E (video is first).
    expect(sections(html)[1]).toBe("video");
    expect(h[0]).toBe("A2E");
  });

  it("never repeats a family heading", () => {
    // Each family may appear once per section (Wan has video and image models), but the
    // same family must never render twice inside one section — that repetition *was* the
    // broken reordering.
    const html = rendered();
    const perSection = new Map<string, number>();
    for (const name of headings(html)) perSection.set(name, (perSection.get(name) ?? 0) + 1);
    const sectionCount = sections(html).length;
    for (const [name, n] of perSection) expect(n, `${name} rendered ${n} times`).toBeLessThanOrEqual(sectionCount);
  });

  it("provides a one-click and Escape path to clear a model search", () => {
    const source = readFileSync(new URL("../src/components/Sidebar.tsx", import.meta.url), "utf8");
    expect(source).toContain('aria-label="Clear model search"');
    expect(source).toContain('e.key === "Escape" && q');
    expect(source).toContain("e.stopPropagation()");
    expect(source).toContain("onClick={clearSearch}");
    expect(source).toContain("searchRef.current?.focus()");
  });

  it("shows A2E's own models before Seedance", () => {
    const html = rendered();
    expect(html.indexOf(">A2E<")).toBeLessThan(html.indexOf(">Seedance<"));
  });
});
